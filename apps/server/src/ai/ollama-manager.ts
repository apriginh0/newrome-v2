import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { OllamaInstallProgress, OllamaSystemStatus } from "@newrome/shared";
import type { SettingsService } from "../services/settings-service.js";
import {
  OLLAMA_CALIBRATED_OPTIONS,
  OLLAMA_DEFAULT_KEEP_ALIVE,
  OLLAMA_DEFAULT_ORIGIN,
} from "./ollama-provider.js";

export const OLLAMA_BASE_MODEL = "qwen3:8b";
export const OLLAMA_CALIBRATED_MODEL = "newrome-juridico:8b";
/**
 * 13.5 GB threshold accounts for 16 GB PCs/laptops where integrated graphics
 * (e.g., AMD Radeon Vega / Intel Iris) reserve 1–2 GB of RAM for video memory.
 */
export const OLLAMA_MIN_RAM_GB = 13.5;
export const OLLAMA_MIN_DISK_GB = 8;
export const DEFAULT_OLLAMA_DOCS_URL = "";

const BYTES_PER_GB = 1024 * 1024 * 1024;

export interface OllamaManagerDeps {
  settingsService: SettingsService;
  dataDir: string;
  fetchFn?: typeof fetch;
  onProgress?: (progress: OllamaInstallProgress) => void;
  getSystemMemory?: () => { totalBytes: number; freeBytes: number };
  getFreeDiskBytes?: (dirPath: string) => number | null;
  getPlatform?: () => string;
  docsInstallUrl?: string;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function resolveOllamaStorageProbePath(fallbackDataDir: string): string {
  const candidates = [
    process.env["OLLAMA_MODELS"]?.trim(),
    process.platform === "linux" ? "/usr/share/ollama/.ollama" : undefined,
    path.join(os.homedir(), ".ollama"),
    fallbackDataDir,
    os.homedir(),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return os.homedir();
}

function defaultGetFreeDiskBytes(dirPath: string): number | null {
  try {
    const probePath = resolveOllamaStorageProbePath(dirPath);
    const stat = fs.statfsSync(probePath);
    return Number(stat.bavail) * Number(stat.bsize);
  } catch {
    return null;
  }
}

function hasModelTag(installed: readonly string[], target: string): boolean {
  const lower = target.toLowerCase();
  return installed.some((name) => {
    const n = name.toLowerCase();
    return n === lower || n === `${lower}:latest`;
  });
}

export class OllamaManagerService {
  private readonly fetchFn: typeof fetch;
  private readonly getSystemMemory: () => { totalBytes: number; freeBytes: number };
  private readonly getFreeDiskBytes: (dirPath: string) => number | null;
  private readonly getPlatform: () => string;
  private readonly docsInstallUrl: string;
  private activeController: AbortController | null = null;
  private progress: OllamaInstallProgress = {
    phase: "idle",
    percent: 0,
    downloadedGb: 0,
    totalGb: 0,
    message: "",
    error: null,
    updatedAt: new Date().toISOString(),
  };

  constructor(private readonly deps: OllamaManagerDeps) {
    this.fetchFn = deps.fetchFn ?? fetch;
    this.getSystemMemory =
      deps.getSystemMemory ?? (() => ({ totalBytes: os.totalmem(), freeBytes: os.freemem() }));
    this.getFreeDiskBytes = deps.getFreeDiskBytes ?? defaultGetFreeDiskBytes;
    this.getPlatform = deps.getPlatform ?? (() => process.platform);
    this.docsInstallUrl =
      deps.docsInstallUrl ?? process.env["NEWROME_DOCS_URL"]?.trim() ?? DEFAULT_OLLAMA_DOCS_URL;
  }

  getProgress(): OllamaInstallProgress {
    return { ...this.progress };
  }

  private setProgress(patch: Partial<OllamaInstallProgress>): void {
    this.progress = {
      ...this.progress,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.deps.onProgress?.(this.getProgress());
  }

  async getStatus(): Promise<OllamaSystemStatus> {
    const mem = this.getSystemMemory();
    const totalRamGb = round1(mem.totalBytes / BYTES_PER_GB);
    const freeRamGb = round1(mem.freeBytes / BYTES_PER_GB);
    const ramEligible = totalRamGb >= OLLAMA_MIN_RAM_GB;

    const freeDiskBytes = this.getFreeDiskBytes(this.deps.dataDir);
    const freeDiskGb = freeDiskBytes !== null ? round1(freeDiskBytes / BYTES_PER_GB) : null;
    const diskEligible = freeDiskGb === null ? true : freeDiskGb >= OLLAMA_MIN_DISK_GB;

    let ollamaRunning = false;
    let ollamaVersion: string | null = null;
    let installedModels: string[] = [];

    try {
      const verRes = await this.fetchFn(`${OLLAMA_DEFAULT_ORIGIN}/api/version`, {
        signal: AbortSignal.timeout(2500),
      });
      if (verRes.ok) {
        ollamaRunning = true;
        const verJson = (await verRes.json()) as { version?: string };
        ollamaVersion = verJson.version ?? null;
      }
    } catch {
      ollamaRunning = false;
    }

    if (ollamaRunning) {
      try {
        const tagsRes = await this.fetchFn(`${OLLAMA_DEFAULT_ORIGIN}/api/tags`, {
          signal: AbortSignal.timeout(3000),
        });
        if (tagsRes.ok) {
          const tagsJson = (await tagsRes.json()) as { models?: Array<{ name?: string }> };
          installedModels = (tagsJson.models ?? [])
            .map((m) => m.name)
            .filter((n): n is string => Boolean(n));
        }
      } catch {
        // non-fatal
      }
    }

    return {
      totalRamGb,
      freeRamGb,
      minRamGb: OLLAMA_MIN_RAM_GB,
      ramEligible,
      freeDiskGb,
      minDiskGb: OLLAMA_MIN_DISK_GB,
      diskEligible,
      ollamaRunning,
      ollamaVersion,
      baseModelName: OLLAMA_BASE_MODEL,
      calibratedModelName: OLLAMA_CALIBRATED_MODEL,
      baseModelInstalled: hasModelTag(installedModels, OLLAMA_BASE_MODEL),
      calibratedModelInstalled: hasModelTag(installedModels, OLLAMA_CALIBRATED_MODEL),
      installedModels,
      platform: this.getPlatform(),
      docsInstallUrl: this.docsInstallUrl,
      installProgress: this.getProgress(),
    };
  }

  async startInstall(options?: { forceOnLowRam?: boolean }): Promise<{
    started: boolean;
    alreadyRunning?: boolean;
    progress: OllamaInstallProgress;
  }> {
    if (this.activeController) {
      return { started: false, alreadyRunning: true, progress: this.getProgress() };
    }

    const status = await this.getStatus();
    if (!status.ollamaRunning) {
      throw new Error(
        "Ollama não detectado em 127.0.0.1:11434. Instale o Ollama seguindo a documentação antes de calibrar.",
      );
    }
    if (!status.ramEligible && !options?.forceOnLowRam) {
      throw new Error(
        `Memória RAM insuficiente (${status.totalRamGb} GB). O modelo seguro mínimo (${OLLAMA_BASE_MODEL}) requer computadores com 16 GB de RAM.`,
      );
    }
    if (!status.diskEligible && !status.baseModelInstalled) {
      throw new Error(
        `Espaço livre insuficiente em disco (${status.freeDiskGb ?? 0} GB). São necessários pelo menos ${OLLAMA_MIN_DISK_GB} GB livres.`,
      );
    }

    const controller = new AbortController();
    this.activeController = controller;
    this.setProgress({
      phase: "checking",
      percent: 0,
      downloadedGb: 0,
      totalGb: 5.2,
      message: "Preparando instalação e calibragem do modelo local...",
      error: null,
    });

    void this.runInstallPipeline(status.baseModelInstalled, controller).finally(() => {
      if (this.activeController === controller) {
        this.activeController = null;
      }
    });

    return { started: true, progress: this.getProgress() };
  }

  cancelInstall(): { cancelled: boolean; progress: OllamaInstallProgress } {
    if (!this.activeController) {
      return { cancelled: false, progress: this.getProgress() };
    }
    this.activeController.abort();
    this.activeController = null;
    this.setProgress({
      phase: "cancelled",
      message: "Download cancelado. Você pode retomar depois de onde parou.",
      error: null,
    });
    return { cancelled: true, progress: this.getProgress() };
  }

  private async runInstallPipeline(
    baseAlreadyInstalled: boolean,
    controller: AbortController,
  ): Promise<void> {
    try {
      if (!baseAlreadyInstalled) {
        await this.pullBaseModel(controller.signal);
      }

      if (controller.signal.aborted) return;
      this.setProgress({
        phase: "calibrating",
        percent: 92,
        message: `Criando perfil jurídico calibrado (${OLLAMA_CALIBRATED_MODEL})...`,
      });
      await this.createCalibratedProfile(controller.signal);

      if (controller.signal.aborted) return;
      this.setProgress({
        phase: "warming_up",
        percent: 97,
        message: "Aquecendo modelo na memória RAM...",
      });
      await this.warmUpCalibratedModel(controller.signal);

      if (controller.signal.aborted) return;
      const current = this.deps.settingsService.getSettings();
      this.deps.settingsService.updateSettings({
        ai: {
          provider: "ollama",
          model: OLLAMA_CALIBRATED_MODEL,
          baseUrl: OLLAMA_DEFAULT_ORIGIN,
          timeoutMs: Math.max(current.ai.timeoutMs, 90000),
        },
      });

      this.setProgress({
        phase: "ready",
        percent: 100,
        message: `IA Local (${OLLAMA_CALIBRATED_MODEL}) instalada, calibrada e ativada!`,
        error: null,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : String(err);
      this.setProgress({
        phase: "error",
        message: "Falha ao instalar/calibrar o modelo local.",
        error: msg,
      });
    }
  }

  private async pullBaseModel(signal: AbortSignal): Promise<void> {
    this.setProgress({
      phase: "pulling",
      percent: 1,
      message: `Baixando ${OLLAMA_BASE_MODEL} (~5,2 GB)...`,
    });

    const res = await this.fetchFn(`${OLLAMA_DEFAULT_ORIGIN}/api/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: OLLAMA_BASE_MODEL, stream: true }),
      signal,
    });
    if (!res.ok) {
      throw new Error(`Falha ao baixar ${OLLAMA_BASE_MODEL} (HTTP ${res.status})`);
    }

    if (!res.body) {
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let lastEmit = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const chunk = JSON.parse(trimmed) as {
            status?: string;
            completed?: number;
            total?: number;
            error?: string;
          };
          if (chunk.error) throw new Error(chunk.error);
          const now = Date.now();
          if (chunk.total && chunk.total > 0 && chunk.completed !== undefined) {
            const pct = Math.min(90, Math.max(1, Math.round((chunk.completed / chunk.total) * 90)));
            if (now - lastEmit >= 350 || pct >= 90) {
              lastEmit = now;
              this.setProgress({
                phase: "pulling",
                percent: pct,
                downloadedGb: round1(chunk.completed / BYTES_PER_GB),
                totalGb: round1(chunk.total / BYTES_PER_GB),
                message: `Baixando ${OLLAMA_BASE_MODEL}: ${round1(chunk.completed / BYTES_PER_GB)} GB / ${round1(chunk.total / BYTES_PER_GB)} GB`,
              });
            }
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && !parseErr.message.includes("JSON")) {
            throw parseErr;
          }
        }
      }
    }
  }

  private async createCalibratedProfile(signal: AbortSignal): Promise<void> {
    const res = await this.fetchFn(`${OLLAMA_DEFAULT_ORIGIN}/api/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_CALIBRATED_MODEL,
        from: OLLAMA_BASE_MODEL,
        parameters: OLLAMA_CALIBRATED_OPTIONS,
        stream: false,
      }),
      signal,
    });
    if (res.ok) return;

    // Fallback for older Ollama 0.3/0.4 daemons that expect raw `modelfile` syntax
    if (res.status === 400 || res.status === 422) {
      const modelfileLines = [
        `FROM ${OLLAMA_BASE_MODEL}`,
        ...Object.entries(OLLAMA_CALIBRATED_OPTIONS).map(([k, v]) => `PARAMETER ${k} ${v}`),
      ].join("\n");
      const fallbackRes = await this.fetchFn(`${OLLAMA_DEFAULT_ORIGIN}/api/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OLLAMA_CALIBRATED_MODEL,
          modelfile: modelfileLines,
          stream: false,
        }),
        signal,
      });
      if (fallbackRes.ok) return;
    }

    const text = await res.text().catch(() => "");
    throw new Error(`Falha ao criar perfil calibrado (HTTP ${res.status}): ${text.slice(0, 160)}`);
  }

  private async warmUpCalibratedModel(signal: AbortSignal): Promise<void> {
    const res = await this.fetchFn(`${OLLAMA_DEFAULT_ORIGIN}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_CALIBRATED_MODEL,
        messages: [{ role: "user", content: "ok" }],
        stream: false,
        think: false,
        keep_alive: OLLAMA_DEFAULT_KEEP_ALIVE,
        options: { ...OLLAMA_CALIBRATED_OPTIONS, num_predict: 8 },
      }),
      signal,
    });
    if (!res.ok) {
      // Non-fatal if warm-up fails after successful create
      return;
    }
  }
}
