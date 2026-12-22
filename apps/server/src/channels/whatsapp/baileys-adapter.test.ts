import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { WAMessage } from "baileys";
import { NodeSqliteDriver } from "../../db/driver.js";
import { runMigrations } from "../../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../../security/secret-store.js";
import { ClientService } from "../../services/client-service.js";
import { ConversationService } from "../../services/conversation-service.js";
import { SettingsService } from "../../services/settings-service.js";
import { AudioTranscriber } from "./audio-transcriber.js";
import { BaileysAdapter, type BaileysSocketLike } from "./baileys-adapter.js";
import { parseMobileApprovalCommand } from "./mobile-approval.js";

function createFakeSocket() {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const socket: BaileysSocketLike = {
    user: { id: "5511000000000:1@s.whatsapp.net" },
    ev: {
      on(event, listener) {
        const list = listeners.get(event) ?? [];
        list.push(listener);
        listeners.set(event, list);
      },
    },
    sendMessage: vi.fn().mockResolvedValue({ key: { id: "bot-msg-1" } }),
    sendPresenceUpdate: vi.fn().mockResolvedValue(undefined),
    end: vi.fn(),
  };
  return {
    socket,
    emit(event: string, payload: unknown) {
      for (const fn of listeners.get(event) ?? []) {
        fn(payload);
      }
    },
  };
}

function setup() {
  const db = new NodeSqliteDriver(":memory:");
  runMigrations(db);
  const store = new SecretStore(
    db,
    new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
  );
  const settings = new SettingsService(db, store);
  settings.updateSettings({
    whatsapp: {
      enabled: true,
      contactFilterMode: "registered_only",
      debounceMs: 0,
      handoffPauseMinutes: 45,
      ignoreGroups: true,
      ignoreBroadcasts: true,
      mobileApprovalEnabled: true,
      ownerPhone: "5511000000000",
    },
  });
  const clients = new ClientService(db, () => "BR");
  const conversations = new ConversationService(db);
  const transcriber = new AudioTranscriber(settings);
  const fake = createFakeSocket();
  const qrList: Array<string | null> = [];

  const adapter = new BaileysAdapter(
    "/tmp/fake-wa-auth",
    settings,
    clients,
    conversations,
    transcriber,
    {
      socketFactory: async () => ({ socket: fake.socket, saveCreds: async () => {} }),
      qrGenerator: async (qr) => `data:image/png;base64,MOCK_${qr}`,
      mediaDownloader: async () => null,
    },
  );
  adapter.onQr((url) => qrList.push(url));
  return { db, settings, clients, conversations, adapter, fake, qrList };
}

describe("BaileysAdapter", () => {
  it("emite QR dataURL ao receber qr e transita para connected", async () => {
    const { db, adapter, fake, qrList } = setup();
    await adapter.start();

    fake.emit("connection.update", { qr: "QR123" });
    await new Promise((r) => setTimeout(r, 10));
    expect(qrList).toContain("data:image/png;base64,MOCK_QR123");
    expect(adapter.getState().status).toBe("qr_required");

    fake.emit("connection.update", { connection: "open" });
    await new Promise((r) => setTimeout(r, 10));
    expect(adapter.getState().status).toBe("connected");
    await adapter.stop();
    db.close();
  });

  it("pausa automação por handoff humano quando dono envia mensagem manual (fromMe)", async () => {
    const { db, clients, conversations, adapter } = setup();
    clients.create({ name: "Fernanda", whatsapp: "5511988887777" });

    await adapter.handleIncomingMessage({
      key: {
        remoteJid: "5511988887777@s.whatsapp.net",
        fromMe: true,
        id: "manual-1",
      },
      message: { conversation: "Oi Fernanda, te ligo já." },
      pushName: "Fernanda",
    } as WAMessage);

    const conv = conversations.findByExternal("whatsapp", "5511988887777");
    expect(conv).not.toBeNull();
    expect(conversations.isHumanPaused(conv!.id)).toBe(true);
    db.close();
  });

  it("ignora grupos e encaminha áudio sem transcrição para revisão humana", async () => {
    const { db, clients, adapter } = setup();
    clients.create({ name: "Rafael", whatsapp: "5511977776666" });
    const received: Array<{ text: string; forceEscalateToHuman?: boolean }> = [];
    adapter.onMessage((m) => {
      received.push(m);
    });

    // Group must be ignored
    await adapter.handleIncomingMessage({
      key: { remoteJid: "120363000000000@g.us", fromMe: false, id: "grp-1" },
      message: { conversation: "Oi grupo" },
    } as WAMessage);

    // Audio without transcription escalates to human
    await adapter.handleIncomingMessage({
      key: { remoteJid: "5511977776666@s.whatsapp.net", fromMe: false, id: "aud-1" },
      message: { audioMessage: { mimetype: "audio/ogg" } },
    } as WAMessage);

    expect(received).toHaveLength(1);
    expect(received[0]?.forceEscalateToHuman).toBe(true);

    // Stale message (>30 min old on reconnect) escalates to human instead of auto-replying
    const twoHoursAgoSec = Math.floor((Date.now() - 2 * 3_600_000) / 1000);
    await adapter.handleIncomingMessage({
      key: { remoteJid: "5511977776666@s.whatsapp.net", fromMe: false, id: "stale-1" },
      message: { conversation: "Oi de 2 horas atrás" },
      messageTimestamp: twoHoursAgoSec,
    } as WAMessage);
    expect(received).toHaveLength(2);
    expect(received[1]?.forceEscalateToHuman).toBe(true);
    db.close();
  });

  it("interpreta e executa comando de aprovação móvel na conversa do próprio dono", async () => {
    const { db, adapter, fake } = setup();
    await adapter.start();

    const handler = vi.fn().mockResolvedValue("Rascunho #A1B2 aprovado!");
    adapter.setMobileApprovalHandler(handler);

    await adapter.handleIncomingMessage({
      key: { remoteJid: "5511000000000@s.whatsapp.net", fromMe: true, id: "cmd-1" },
      message: { conversation: "1 a1b2" },
    } as WAMessage);

    expect(parseMobileApprovalCommand("APROVAR A1B2")).toEqual({
      action: "approve",
      code: "A1B2",
    });
    expect(parseMobileApprovalCommand("0 F09E")).toEqual({ action: "reject", code: "F09E" });
    expect(handler).toHaveBeenCalledWith({ action: "approve", code: "A1B2" });
    expect(fake.socket.sendMessage).toHaveBeenCalledWith("5511000000000@s.whatsapp.net", {
      text: "Rascunho #A1B2 aprovado!",
    });
    await adapter.stop();
    db.close();
  });
});
