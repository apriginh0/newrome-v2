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

  it("P0.3: nunca sobrescreve arquivo de chave mestra existente quando cofre falha ao decifrar", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-desktop-sec-lock-"));
    const keyPath = path.join(dir, "master.key");
    const originalCiphertext = Buffer.from("ENCRYPTED_BINARY_BLOB_FROM_KEYRING", "utf8");
    fs.writeFileSync(keyPath, originalCiphertext, { mode: 0o600 });

    const lockedStorage: SafeStorageLike = {
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => "gnome_libsecret",
      encryptString: (plain) => Buffer.from(`NEW:${plain}`, "utf8"),
      decryptString: () => {
        throw new Error("Keyring is locked");
      },
    };

    try {
      expect(() => loadOrCreateDesktopMasterKey(keyPath, lockedStorage, "linux")).toThrow(
        /could not be decrypted by the OS keyring/i,
      );
      // File bytes on disk MUST remain completely intact
      expect(fs.readFileSync(keyPath).equals(originalCiphertext)).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
