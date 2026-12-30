import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { ensureSecureDir, writeFileAtomic } from "../paths.js";

export const MAX_BACKUP_COMPRESSED_BLOBS_BYTES = 35 * 1024 * 1024; // 35 MB compressed cap
const MAX_SINGLE_RESTORED_BLOB_BYTES = 12 * 1024 * 1024; // 12 MB anti-Zip-Bomb cap per file

export interface EmbeddedBackupBlob {
  kind: "contract_template" | "client_file";
  relativePath: string;
  sha256: string;
  gzipB64: string;
}

export interface BackupVaultDirs {
  clientFilesDir: string;
  contractTemplatesDir: string;
}

function resolveSafeBlobPath(baseDir: string, relativePath: string): string | null {
  if (!relativePath || path.isAbsolute(relativePath)) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export function collectVaultBlobsForBackup(
  dirs: BackupVaultDirs | undefined,
  contractRows: readonly Record<string, unknown>[],
  clientFileRows: readonly Record<string, unknown>[],
): { blobs: EmbeddedBackupBlob[]; skippedLargeBlobsCount: number } {
  if (!dirs) {
    return { blobs: [], skippedLargeBlobsCount: 0 };
  }

  const blobs: EmbeddedBackupBlob[] = [];
  let totalCompressedBytes = 0;
  let skippedLargeBlobsCount = 0;

  const tryCollect = (
    kind: EmbeddedBackupBlob["kind"],
    baseDir: string,
    relativePathRaw: unknown,
  ) => {
    if (typeof relativePathRaw !== "string" || !relativePathRaw) return;
    const absPath = resolveSafeBlobPath(baseDir, relativePathRaw);
    if (!absPath || !fs.existsSync(absPath)) return;

    try {
      const raw = fs.readFileSync(absPath);
      if (raw.byteLength === 0 || raw.byteLength > MAX_SINGLE_RESTORED_BLOB_BYTES) {
        skippedLargeBlobsCount++;
        return;
      }
      const compressed = zlib.gzipSync(raw);
      if (totalCompressedBytes + compressed.byteLength > MAX_BACKUP_COMPRESSED_BLOBS_BYTES) {
        skippedLargeBlobsCount++;
        return;
      }
      totalCompressedBytes += compressed.byteLength;
      const sha256 = crypto.createHash("sha256").update(raw).digest("hex");
      blobs.push({
        kind,
        relativePath: relativePathRaw,
        sha256,
        gzipB64: compressed.toString("base64"),
      });
    } catch {
      skippedLargeBlobsCount++;
    }
  };

  // Prioritize office contract templates first, then client files
  for (const row of contractRows) {
    tryCollect("contract_template", dirs.contractTemplatesDir, row["relative_path"]);
  }
  for (const row of clientFileRows) {
    tryCollect("client_file", dirs.clientFilesDir, row["relative_path"]);
  }

  return { blobs, skippedLargeBlobsCount };
}

export function restoreVaultBlobsFromBackup(
  dirs: BackupVaultDirs | undefined,
  blobs: readonly EmbeddedBackupBlob[] | undefined,
): number {
  if (!dirs || !blobs || blobs.length === 0) return 0;

  let restored = 0;
  for (const blob of blobs) {
    const baseDir =
      blob.kind === "contract_template" ? dirs.contractTemplatesDir : dirs.clientFilesDir;
    const absPath = resolveSafeBlobPath(baseDir, blob.relativePath);
    if (!absPath) continue;

    try {
      const compressed = Buffer.from(blob.gzipB64, "base64");
      const raw = zlib.gunzipSync(compressed, {
        maxOutputLength: MAX_SINGLE_RESTORED_BLOB_BYTES,
      });
      if (blob.sha256) {
        const actualSha = crypto.createHash("sha256").update(raw).digest("hex");
        if (actualSha !== blob.sha256) continue;
      }
      ensureSecureDir(path.dirname(absPath));
      writeFileAtomic(absPath, raw, 0o600);
      restored++;
    } catch {
      // Skip malformed blob without aborting database restore
    }
  }
  return restored;
}
