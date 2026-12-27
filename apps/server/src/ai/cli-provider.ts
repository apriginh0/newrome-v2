import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AIDecisionSchema,
  type AIDecision,
  type CliToolId,
  type CliToolStatus,
} from "@newrome/shared";
import type { ConversationTurn } from "./ai-engine.js";

export interface CliToolSpec {
  id: CliToolId;
  label: string;
  command: string;
  loginCommand: string;
  subscriptionHint: string;
  buildInvocation: (model: string, prompt: string) => { args: string[]; stdin: string };
}

export const CLI_TOOL_SPECS: Record<CliToolId, CliToolSpec> = {
  antigravity: {
    id: "antigravity",
    label: "Antigravity CLI (Google)",
    command: "agy",
    loginCommand: "agy login",
    subscriptionHint: "Conta Google / Google AI Pro / Ultra / Workspace",
    buildInvocation: (model, prompt) => {
      const clean = model.trim();
      const args = [
        "--output-format",
        "json",
        "--disable-slash-commands",
        "--sandbox",
        "--no-server",
      ];
      if (clean && clean !== "default") {
        args.push("--model", clean);
      }
      // `agy --print` requires the prompt attached to the flag (`--print=<prompt>`),
      // avoiding flag parsing ambiguity even if the prompt starts with `-`.
      args.push(`--print=${prompt}`);
      return { args, stdin: "" };
    },
  },
  claude: {
    id: "claude",
    label: "Claude Code (Anthropic)",
    command: "claude",
    loginCommand: "claude login",
    subscriptionHint: "Assinatura Claude Pro / Max",
    buildInvocation: (model, prompt) => {
      const clean = model.trim();
      // Disable all agent tools & external MCP servers so untrusted client text cannot trigger tool calls
      const args = ["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config"];
      if (clean && clean !== "default") {
        args.push("--model", clean);
      }
      return { args, stdin: prompt };
    },
  },
  codex: {
    id: "codex",
    label: "Codex CLI (OpenAI)",
    command: "codex",
    loginCommand: "codex login",
    subscriptionHint: "Assinatura ChatGPT Plus / Pro",
    buildInvocation: (model, prompt) => {
      const clean = model.trim();
      const args = ["exec", "--sandbox", "read-only", "--skip-git-repo-check"];
      if (clean && clean !== "default") {
        args.push("--model", clean);
      }
      args.push("-");
      return { args, stdin: prompt };
    },
  },
};

export interface CliExecResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

export type CliCommandRunner = (params: {
  executable: string;
  args: string[];
  stdin: string;
  timeoutMs: number;
}) => Promise<CliExecResult>;

export function resolveExecutableInPath(
  command: string,
  envPath = process.env["PATH"] ?? "",
  platform: NodeJS.Platform = process.platform,
): string | null {
  if (!/^[a-z0-9_-]+$/i.test(command)) {
    return null;
  }
  const delimiter = platform === "win32" ? ";" : ":";
  const dirs = envPath
    .split(delimiter)
    .map((d) => d.trim())
    .filter(Boolean);
  if (platform !== "win32" && envPath === (process.env["PATH"] ?? "")) {
    const localBin = path.join(os.homedir(), ".local", "bin");
    if (!dirs.includes(localBin)) {
      dirs.push(localBin);
    }
  }
  const extensions = platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];

  for (const dir of dirs) {
    for (const ext of extensions) {
      const candidate = path.join(dir, `${command}${ext}`);
      try {
        fs.accessSync(candidate, platform === "win32" ? fs.constants.F_OK : fs.constants.X_OK);
        const stat = fs.statSync(candidate);
        if (stat.isFile()) {
          return candidate;
        }
      } catch {
        // continue searching PATH
      }
    }
  }
  return null;
}

export function detectCliTools(
  envPath = process.env["PATH"] ?? "",
  platform: NodeJS.Platform = process.platform,
): CliToolStatus[] {
  return (Object.values(CLI_TOOL_SPECS) as CliToolSpec[]).map((spec) => ({
    id: spec.id,
    label: spec.label,
    command: spec.command,
    available: resolveExecutableInPath(spec.command, envPath, platform) !== null,
    loginCommand: spec.loginCommand,
    subscriptionHint: spec.subscriptionHint,
  }));
}

const ALLOWED_CLI_ENV_KEYS = new Set([
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "USERPROFILE",
  "HOMEDRIVE",
  "HOMEPATH",
  "APPDATA",
  "LOCALAPPDATA",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_RUNTIME_DIR",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TEMP",
  "TMP",
  "TMPDIR",
  "SYSTEMROOT",
  "WINDIR",
  "COMSPEC",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
]);

/**
 * Builds a minimal scrubbed environment for CLI subprocesses so internal NewRome secrets
 * (`NEWROME_MASTER_KEY_B64`, `NEWROME_API_TOKEN`, BYOK API keys) are NEVER inherited.
 */
export function buildSafeCliEnv(sourceEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const safe: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(sourceEnv)) {
    if (typeof value !== "string") continue;
    const upper = key.toUpperCase();
    if (upper.startsWith("NEWROME_")) continue;
    if (ALLOWED_CLI_ENV_KEYS.has(key) || ALLOWED_CLI_ENV_KEYS.has(upper)) {
      safe[key] = value;
    }
  }
  return safe;
}

/**
 * On Windows, npm-installed CLIs are `.cmd` shims that fail under `spawn(..., { shell: false })`
 * (Node CVE-2024-27980). Extracts the underlying `.js`/`.mjs`/`.cjs` entrypoint so we invoke
 * `node.exe` directly while keeping `shell: false`.
 */
export function resolveSpawnCommand(
  executable: string,
  args: string[],
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[] } {
  if (platform === "win32" && /\.(cmd|bat)$/i.test(executable)) {
    try {
      const shimContent = fs.readFileSync(executable, "utf8");
      const match = /"%dp0%\\([^"]+\.(?:m?js|cjs))"/i.exec(shimContent);
      if (match?.[1]) {
        const scriptPath = path.resolve(path.dirname(executable), match[1]);
        if (fs.existsSync(scriptPath)) {
          return { command: process.execPath, args: [scriptPath, ...args] };
        }
      }
    } catch {
      // Fall through to executable as-is if shim cannot be parsed
    }
  }
  return { command: executable, args };
}

export const defaultCliCommandRunner: CliCommandRunner = ({
  executable,
  args,
  stdin,
  timeoutMs,
}) => {
  return new Promise((resolve, reject) => {
    const isolatedCwd = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-cli-"));
    const cleanupCwd = () => {
      try {
        fs.rmSync(isolatedCwd, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup failure
      }
    };

    const resolved = resolveSpawnCommand(executable, args);
    const child = spawn(resolved.command, resolved.args, {
      cwd: isolatedCwd,
      env: buildSafeCliEnv(process.env),
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
      windowsHide: true,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGTERM");
      cleanupCwd();
      reject(new Error(`CLI execution timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupCwd();
      reject(err);
    });

    child.on("close", (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupCwd();
      resolve({
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        exitCode,
      });
    });

    if (stdin.length > 0) {
      child.stdin.write(stdin, "utf8");
    }
    child.stdin.end();
  });
};

export interface CliUnwrappedOutput {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export function extractCliUsage(
  tool: CliToolId,
  rawStdout: string,
  fallbackPromptChars = 0,
): CliUnwrappedOutput {
  const text = unwrapCliStdout(tool, rawStdout);
  let inputTokens = 0;
  let outputTokens = 0;

  const trimmed = rawStdout.trim();
  if (trimmed && (tool === "claude" || tool === "antigravity")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        usage?: {
          input_tokens?: unknown;
          output_tokens?: unknown;
          inputTokens?: unknown;
          outputTokens?: unknown;
        };
      };
      const u = parsed?.usage;
      if (u && typeof u === "object") {
        const rawIn = Number(u.input_tokens ?? u.inputTokens ?? 0);
        const rawOut = Number(u.output_tokens ?? u.outputTokens ?? 0);
        if (Number.isFinite(rawIn) && rawIn > 0) inputTokens = Math.round(rawIn);
        if (Number.isFinite(rawOut) && rawOut > 0) outputTokens = Math.round(rawOut);
      }
    } catch {
      // ignore non-JSON stdout
    }
  }

  // Fallback character-based estimate (~4 chars/token) when a CLI omits token usage
  if (inputTokens === 0 && fallbackPromptChars > 0) {
    inputTokens = Math.max(1, Math.ceil(fallbackPromptChars / 4));
  }
  if (outputTokens === 0 && text.length > 0) {
    outputTokens = Math.max(1, Math.ceil(text.length / 4));
  }

  return { text, inputTokens, outputTokens };
}

export function unwrapCliStdout(tool: CliToolId, rawStdout: string): string {
  const trimmed = rawStdout.trim();
  if (!trimmed) return "";

  // Claude Code & Antigravity CLI `--output-format json` wrap the text in a JSON envelope
  if (tool === "claude" || tool === "antigravity") {
    try {
      const parsed = JSON.parse(trimmed) as {
        result?: unknown;
        response?: unknown;
        text?: unknown;
        is_error?: boolean;
        status?: string;
        error?: unknown;
      };
      if (parsed && typeof parsed === "object") {
        if (parsed.is_error && typeof parsed.result === "string") {
          throw new Error(parsed.result);
        }
        if (parsed.status === "ERROR" && typeof parsed.error === "string" && parsed.error.trim()) {
          throw new Error(parsed.error.trim());
        }
        if (typeof parsed.result === "string") {
          return parsed.result.trim();
        }
        if (typeof parsed.response === "string") {
          return parsed.response.trim();
        }
        if (typeof parsed.text === "string") {
          return parsed.text.trim();
        }
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes("JSON")) {
        throw err;
      }
    }
  }

  return trimmed;
}

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("CLI returned empty output");
  }

  // 1. Direct JSON
  try {
    return JSON.parse(trimmed);
  } catch {
    // try fenced or embedded JSON
  }

  // 2. Markdown ```json ... ``` block
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // fall through to balanced brace scan
    }
  }

  // 3. Balanced top-level `{ ... }` scan
  const startIdx = trimmed.indexOf("{");
  if (startIdx >= 0) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = startIdx; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          const slice = trimmed.slice(startIdx, i + 1);
          return JSON.parse(slice);
        }
      }
    }
  }

  throw new Error("Could not extract valid JSON from CLI output");
}

function buildCliDecisionPrompt(system: string, messages: ConversationTurn[]): string {
  const transcript = messages
    .map((m) => `${m.role === "user" ? "CLIENTE" : "ASSISTENTE"}: ${m.content}`)
    .join("\n\n");

  return [
    system,
    "",
    "FORMATO OBRIGATÓRIO DE SAÍDA:",
    "Responda APENAS com um objeto JSON válido (sem explicações antes ou depois), seguindo exatamente este contrato:",
    '{"action":"reply"|"draft"|"ignore"|"escalate","confidence":0.0,"matchedGuidelineIds":[],"replyText":"texto ou null","reason":"motivo curto"}',
    "",
    "<<<CONVERSA>>>",
    transcript,
    "<<<FIM_CONVERSA>>>",
  ].join("\n");
}

export async function runCliDecision(params: {
  cliTool: CliToolId;
  model: string;
  system: string;
  messages: ConversationTurn[];
  timeoutMs: number;
  runner?: CliCommandRunner;
}): Promise<{ output: AIDecision; inputTokens: number; outputTokens: number }> {
  const spec = CLI_TOOL_SPECS[params.cliTool];
  if (!spec) {
    throw new Error(`Unsupported CLI tool: ${String(params.cliTool)}`);
  }

  const executable =
    params.runner !== undefined ? spec.command : resolveExecutableInPath(spec.command);
  if (!executable) {
    throw new Error(
      `CLI "${spec.command}" not found in PATH. Install it and run "${spec.loginCommand}" first.`,
    );
  }

  const runner = params.runner ?? defaultCliCommandRunner;
  const prompt = buildCliDecisionPrompt(params.system, params.messages);
  const invocation = spec.buildInvocation(params.model, prompt);
  const res = await runner({
    executable,
    args: invocation.args,
    stdin: invocation.stdin,
    timeoutMs: params.timeoutMs,
  });

  if (res.exitCode !== 0) {
    const detail = (res.stderr || res.stdout).trim().slice(0, 300);
    throw new Error(
      `CLI "${spec.command}" exited with code ${res.exitCode ?? "null"}${detail ? `: ${detail}` : ""}`,
    );
  }

  const {
    text: unwrapped,
    inputTokens,
    outputTokens,
  } = extractCliUsage(params.cliTool, res.stdout, prompt.length);
  const json = extractJsonFromText(unwrapped);
  const parsed = AIDecisionSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`CLI JSON failed schema validation: ${parsed.error.issues[0]?.message ?? ""}`);
  }

  return {
    output: parsed.data,
    inputTokens,
    outputTokens,
  };
}

export async function runCliPlainText(params: {
  cliTool: CliToolId;
  model: string;
  system: string;
  userPrompt: string;
  timeoutMs: number;
  runner?: CliCommandRunner;
}): Promise<CliUnwrappedOutput> {
  const spec = CLI_TOOL_SPECS[params.cliTool];
  const executable =
    params.runner !== undefined ? spec.command : resolveExecutableInPath(spec.command);
  if (!executable) {
    throw new Error(
      `CLI "${spec.command}" not found in PATH. Install it and run "${spec.loginCommand}" first.`,
    );
  }

  const runner = params.runner ?? defaultCliCommandRunner;
  const fullPrompt = `${params.system}\n\n${params.userPrompt}`;
  const invocation = spec.buildInvocation(params.model, fullPrompt);
  const res = await runner({
    executable,
    args: invocation.args,
    stdin: invocation.stdin,
    timeoutMs: params.timeoutMs,
  });

  if (res.exitCode !== 0) {
    const detail = (res.stderr || res.stdout).trim().slice(0, 300);
    throw new Error(
      `CLI "${spec.command}" exited with code ${res.exitCode ?? "null"}${detail ? `: ${detail}` : ""}`,
    );
  }

  return extractCliUsage(params.cliTool, res.stdout, fullPrompt.length);
}
