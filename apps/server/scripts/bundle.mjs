import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(serverRoot, "..", "..");
const bundleDir = path.join(serverRoot, "bundle");

export async function buildServerBundle() {
  fs.rmSync(bundleDir, { recursive: true, force: true });
  fs.mkdirSync(bundleDir, { recursive: true });

  const outfile = path.join(bundleDir, "server.mjs");

  await build({
    entryPoints: [path.join(serverRoot, "src", "index.ts")],
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    outfile,
    external: ["better-sqlite3", "bun:sqlite", "sharp", "jimp", "link-preview-js", "fsevents"],
    define: {
      __BUILD_TELEMETRY_URL__: JSON.stringify(process.env["NEWROME_TELEMETRY_URL"] ?? ""),
      __BUILD_TELEMETRY_INGEST_TOKEN__: JSON.stringify(
        process.env["NEWROME_TELEMETRY_TOKEN"] ?? "",
      ),
    },
    banner: {
      js: 'import { createRequire as __nrCreateRequire } from "node:module"; const require = __nrCreateRequire(import.meta.url);',
    },
    logLevel: "warning",
  });

  // Baileys v7 loads WASM assets relative to import.meta.url (`./wasm/simd.wasm`, `./wasm/nosimd.wasm`)
  const wasmSrc = path.join(repoRoot, "node_modules", "baileys-core", "dist", "wasm");
  if (!fs.existsSync(wasmSrc)) {
    throw new Error(`Baileys WASM directory not found at ${wasmSrc}`);
  }
  fs.cpSync(wasmSrc, path.join(bundleDir, "wasm"), { recursive: true });

  fs.writeFileSync(
    path.join(bundleDir, "package.json"),
    JSON.stringify({ name: "newrome-server-bundle", private: true, type: "module" }, null, 2) +
      "\n",
    "utf8",
  );

  return outfile;
}

const isDirect =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isDirect) {
  buildServerBundle().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
