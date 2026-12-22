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
  };
}
