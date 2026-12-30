import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import envPaths from "env-paths";

export interface AppPaths {
  dataDir: string;
  configDir: string;
  cacheDir: string;
  logDir: string;
  dbPath: string;
  masterKeyPath: string;
  waAuthDir: string;
  waAuthDbPath: string;
  logFilePath: string;
  clientFilesDir: string;
  contractTemplatesDir: string;
}

export function ensureSecureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dirPath, 0o700);
  } catch {
    // chmod may be a no-op on Windows filesystems
  }
}

export function ensureSecureFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // chmod may be a no-op on Windows filesystems
  }
}

/**
 * Atomic write (`temp` in same directory -> `0600` -> `rename`) to prevent truncated
 * or corrupted critical files (such as master keys or snapshots) on power loss.
 */
export function writeFileAtomic(filePath: string, data: string | Buffer, mode = 0o600): void {
  const dir = path.dirname(filePath);
  ensureSecureDir(dir);
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmpPath, data, { mode });
    try {
      fs.chmodSync(tmpPath, mode);
    } catch {
      // chmod may be a no-op on Windows filesystems
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export function resolveAppPaths(overrideDataDir?: string): AppPaths {
  const baseOverride = overrideDataDir ?? process.env["NEWROME_DATA_DIR"];
  if (baseOverride) {
    const resolved = path.resolve(baseOverride);
    return {
      dataDir: resolved,
      configDir: path.join(resolved, "config"),
      cacheDir: path.join(resolved, "cache"),
      logDir: path.join(resolved, "logs"),
      dbPath: path.join(resolved, "newrome.db"),
      masterKeyPath: path.join(resolved, "master.key"),
      waAuthDir: path.join(resolved, "wa_auth"),
      waAuthDbPath: path.join(resolved, "wa_auth.db"),
      logFilePath: path.join(resolved, "logs", "newrome.log"),
      clientFilesDir: path.join(resolved, "client-files"),
      contractTemplatesDir: path.join(resolved, "contract-templates"),
    };
  }

  const paths = envPaths("newrome", { suffix: "" });
  return {
    dataDir: paths.data,
    configDir: paths.config,
    cacheDir: paths.cache,
    logDir: paths.log,
    dbPath: path.join(paths.data, "newrome.db"),
    masterKeyPath: path.join(paths.data, "master.key"),
    waAuthDir: path.join(paths.data, "wa_auth"),
    waAuthDbPath: path.join(paths.data, "wa_auth.db"),
    logFilePath: path.join(paths.log, "newrome.log"),
    clientFilesDir: path.join(paths.data, "client-files"),
    contractTemplatesDir: path.join(paths.data, "contract-templates"),
  };
}
