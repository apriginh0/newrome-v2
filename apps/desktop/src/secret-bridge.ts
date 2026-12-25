import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
  getSelectedStorageBackend?: () =>
    "basic_text" | "gnome_libsecret" | "kwallet" | "kwallet5" | "kwallet6" | "unknown";
}

export interface DesktopMasterKeyResult {
  masterKeyB64: string;
  backend: string;
  secure: boolean;
  warning: string | null;
}

const KEY_BYTES = 32;

export function loadOrCreateDesktopMasterKey(
  keyFilePath: string,
  safeStorage: SafeStorageLike,
  platform: NodeJS.Platform,
): DesktopMasterKeyResult {
  const backend =
    platform === "linux"
      ? (safeStorage.getSelectedStorageBackend?.() ?? "unknown")
      : safeStorage.isEncryptionAvailable()
        ? `${platform}_safestorage`
        : "file_fallback";

  const linuxInsecure = platform === "linux" && (backend === "basic_text" || backend === "unknown");
  const encryptionAvailable = safeStorage.isEncryptionAvailable();

  const secure = encryptionAvailable && !linuxInsecure;
  const warning = secure
    ? null
    : linuxInsecure
      ? "OS keyring (libsecret/KWallet) is unavailable; Electron is using basic_text storage. Secrets are weakly protected on disk."
      : "OS encryption is unavailable; master key is stored with file permissions only (0600).";

  fs.mkdirSync(path.dirname(keyFilePath), { recursive: true });

  if (fs.existsSync(keyFilePath)) {
    const raw = fs.readFileSync(keyFilePath);
    if (encryptionAvailable) {
      try {
        const decrypted = safeStorage.decryptString(raw).trim();
        const buf = Buffer.from(decrypted, "base64");
        if (buf.length === KEY_BYTES) {
          return { masterKeyB64: decrypted, backend, secure, warning };
        }
      } catch {
        // Fallback check only if the file is an exact legacy plain-text Base64 key written before safeStorage was enabled
      }
    }
    const plain = raw.toString("utf8").trim();
    if (/^[A-Za-z0-9+/]{43}=$/.test(plain)) {
      const buf = Buffer.from(plain, "base64");
      if (buf.length === KEY_BYTES) {
        return { masterKeyB64: plain, backend, secure, warning };
      }
    }
    // CRITICAL INVARIANT: Never overwrite an existing master key file on keyring failure —
    // doing so would permanently destroy access to every stored secret in SQLite.
    throw new Error(
      `Existing master key file at "${keyFilePath}" could not be decrypted by the OS keyring (${backend}). Unlock your system keyring (GNOME Keyring/KWallet/DPAPI) and restart NewRome, or manually back up and remove the file to reset secrets.`,
    );
  }

  const generatedB64 = crypto.randomBytes(KEY_BYTES).toString("base64");
  const content = encryptionAvailable
    ? safeStorage.encryptString(generatedB64)
    : Buffer.from(generatedB64, "utf8");
  const tmpPath = `${keyFilePath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, { mode: 0o600 });
    try {
      fs.chmodSync(tmpPath, 0o600);
    } catch {
      // chmod may be a no-op on Windows
    }
    fs.renameSync(tmpPath, keyFilePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }

  return { masterKeyB64: generatedB64, backend, secure, warning };
}
