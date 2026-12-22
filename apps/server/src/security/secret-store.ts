import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseDriver } from "../db/driver.js";

const CIPHER_PREFIX = "enc:v1:";
const KEY_BYTES = 32;

export interface StorageBackendInfo {
  backend: string;
  secure: boolean;
  warning: string | null;
}

export interface MasterKeyProvider {
  getMasterKey(): Buffer;
  getBackendInfo(): StorageBackendInfo;
}

export class FileMasterKeyProvider implements MasterKeyProvider {
  private cachedKey: Buffer | null = null;

  constructor(private readonly keyFilePath: string) {}

  getMasterKey(): Buffer {
    if (this.cachedKey) {
      return this.cachedKey;
    }

    if (fs.existsSync(this.keyFilePath)) {
      const raw = fs.readFileSync(this.keyFilePath, "utf8").trim();
      const buf = Buffer.from(raw, "base64");
      if (buf.length !== KEY_BYTES) {
        throw new Error("Invalid master key length on disk");
      }
      this.cachedKey = buf;
      return buf;
    }

    fs.mkdirSync(path.dirname(this.keyFilePath), { recursive: true });
    const generated = crypto.randomBytes(KEY_BYTES);
    fs.writeFileSync(this.keyFilePath, generated.toString("base64"), { mode: 0o600 });
    try {
      fs.chmodSync(this.keyFilePath, 0o600);
    } catch {
      // chmod may be a no-op on Windows filesystems
    }
    this.cachedKey = generated;
    return generated;
  }

  getBackendInfo(): StorageBackendInfo {
    return {
      backend: "file_aes256_gcm",
      secure: true,
      warning: null,
    };
  }
}

export class InjectedMasterKeyProvider implements MasterKeyProvider {
  private readonly key: Buffer;
  private readonly info: StorageBackendInfo;

  constructor(keyBase64: string, backendName: string) {
    const buf = Buffer.from(keyBase64, "base64");
    if (buf.length !== KEY_BYTES) {
      throw new Error("Injected master key must decode to 32 bytes");
    }
    this.key = buf;
    const isInsecure = backendName === "basic_text" || backendName === "unknown";
    this.info = {
      backend: backendName,
      secure: !isInsecure,
      warning: isInsecure
        ? "OS keyring is unavailable (basic_text backend). Secrets are weakly protected on disk."
        : null,
    };
  }

  getMasterKey(): Buffer {
    return this.key;
  }

  getBackendInfo(): StorageBackendInfo {
    return this.info;
  }
}

export function createDefaultMasterKeyProvider(keyFilePath: string): MasterKeyProvider {
  const injectedB64 = process.env["NEWROME_MASTER_KEY_B64"];
  if (injectedB64) {
    const backendName = process.env["NEWROME_STORAGE_BACKEND"] ?? "electron_safestorage";
    return new InjectedMasterKeyProvider(injectedB64, backendName);
  }
  return new FileMasterKeyProvider(keyFilePath);
}

export class SecretStore {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly keyProvider: MasterKeyProvider,
  ) {}

  getBackendInfo(): StorageBackendInfo {
    return this.keyProvider.getBackendInfo();
  }

  encrypt(plaintext: string): string {
    const key = this.keyProvider.getMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${CIPHER_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${ciphertext.toString("base64")}`;
  }

  decrypt(encoded: string): string {
    if (!encoded.startsWith(CIPHER_PREFIX)) {
      throw new Error("Unsupported secret encoding format");
    }
    const payload = encoded.slice(CIPHER_PREFIX.length);
    const parts = payload.split(":");
    const ivB64 = parts[0];
    const tagB64 = parts[1];
    const dataB64 = parts[2];
    if (!ivB64 || !tagB64 || !dataB64) {
      throw new Error("Malformed encrypted secret payload");
    }
    const key = this.keyProvider.getMasterKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  }

  set(name: string, value: string): void {
    const dbKey = `secret:${name}`;
    if (!value) {
      this.db.run("DELETE FROM configs WHERE key = ?", dbKey);
      return;
    }
    const encrypted = this.encrypt(value);
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO configs (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      dbKey,
      JSON.stringify(encrypted),
      now,
    );
  }

  get(name: string): string | null {
    const row = this.db.get<{ value_json: string }>(
      "SELECT value_json FROM configs WHERE key = ?",
      `secret:${name}`,
    );
    if (!row) {
      return null;
    }
    const encoded = JSON.parse(row.value_json) as unknown;
    if (typeof encoded !== "string") {
      return null;
    }
    return this.decrypt(encoded);
  }

  has(name: string): boolean {
    const row = this.db.get<{ key: string }>(
      "SELECT key FROM configs WHERE key = ?",
      `secret:${name}`,
    );
    return row !== undefined;
  }

  delete(name: string): void {
    this.db.run("DELETE FROM configs WHERE key = ?", `secret:${name}`);
  }

  listSecretNames(): string[] {
    return this.db
      .all<{ key: string }>("SELECT key FROM configs WHERE key LIKE 'secret:%'")
      .map((row) => row.key.slice("secret:".length));
  }
}
