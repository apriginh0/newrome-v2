import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadOrCreateDesktopMasterKey, type SafeStorageLike } from "./secret-bridge.js";

describe("loadOrCreateDesktopMasterKey", () => {
  it("usa safeStorage seguro (gnome_libsecret) e persiste/recarrega a mesma chave", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-desktop-sec-"));
    const keyPath = path.join(dir, "master.key");
    const mockStorage: SafeStorageLike = {
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => "gnome_libsecret",
      encryptString: (plain) => Buffer.from(`ENC:${plain}`, "utf8"),
      decryptString: (buf) => buf.toString("utf8").replace(/^ENC:/, ""),
    };

    try {
      const first = loadOrCreateDesktopMasterKey(keyPath, mockStorage, "linux");
      expect(first.secure).toBe(true);
      expect(first.backend).toBe("gnome_libsecret");
      expect(first.warning).toBeNull();

      const second = loadOrCreateDesktopMasterKey(keyPath, mockStorage, "linux");
      expect(second.masterKeyB64).toBe(first.masterKeyB64);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("sinaliza inseguro quando Linux usa basic_text", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-desktop-sec-"));
    const keyPath = path.join(dir, "master.key");
    const mockStorage: SafeStorageLike = {
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => "basic_text",
      encryptString: (plain) => Buffer.from(plain, "utf8"),
      decryptString: (buf) => buf.toString("utf8"),
    };

    try {
      const res = loadOrCreateDesktopMasterKey(keyPath, mockStorage, "linux");
      expect(res.secure).toBe(false);
      expect(res.backend).toBe("basic_text");
      expect(res.warning).toMatch(/basic_text/i);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
