import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { FileMasterKeyProvider, InjectedMasterKeyProvider, SecretStore } from "./secret-store.js";

describe("SecretStore", () => {
  it("criptografa segredos com AES-256-GCM e nunca grava texto puro no SQLite", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-sec-test-"));
    const db = new NodeSqliteDriver(":memory:");
    try {
      runMigrations(db);
      const provider = new FileMasterKeyProvider(path.join(tmpDir, "master.key"));
      const store = new SecretStore(db, provider);

      store.set("ai_api_key", "sk-super-secret-12345");
      expect(store.has("ai_api_key")).toBe(true);
      expect(store.get("ai_api_key")).toBe("sk-super-secret-12345");

      const rawRow = db.get<{ value_json: string }>(
        "SELECT value_json FROM configs WHERE key = 'secret:ai_api_key'",
      );
      expect(rawRow?.value_json).toContain("enc:v1:");
      expect(rawRow?.value_json).not.toContain("sk-super-secret-12345");

      store.set("ai_api_key", "");
      expect(store.has("ai_api_key")).toBe(false);
      expect(store.get("ai_api_key")).toBeNull();
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("rejeita payload adulterado e sinaliza backend inseguro basic_text no Linux", () => {
    const db = new NodeSqliteDriver(":memory:");
    try {
      runMigrations(db);
      const key = crypto.randomBytes(32).toString("base64");
      const provider = new InjectedMasterKeyProvider(key, "basic_text");
      const store = new SecretStore(db, provider);

      const info = store.getBackendInfo();
      expect(info.secure).toBe(false);
      expect(info.backend).toBe("basic_text");
      expect(info.warning).toBeTruthy();

      const encrypted = store.encrypt("segredo");
      const tampered = encrypted.slice(0, -4) + "AAAA";
      expect(() => store.decrypt(tampered)).toThrow();
    } finally {
      db.close();
    }
  });
});
