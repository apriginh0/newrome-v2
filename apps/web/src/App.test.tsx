import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

const mockStatus = {
  version: "2.0.0-alpha",
  mode: "copilot",
  panicPaused: false,
  channels: {
    email: {
      channel: "email",
      status: "stopped",
      lastError: null,
      connectedAt: null,
      updatedAt: "2026-12-22T00:00:00Z",
    },
    whatsapp: {
      channel: "whatsapp",
      status: "stopped",
      lastError: null,
      qrDataUrl: null,
      connectedAt: null,
      updatedAt: "2026-12-22T00:00:00Z",
    },
  },
  pendingDraftsCount: 1,
  security: {
    retentionDays: 90,
    storageBackend: "file_aes256_gcm",
    storageSecure: true,
    storageWarning: null,
  },
};

const mockSettings = {
  ai: {
    provider: "openai",
    model: "gpt-4o-mini",
    baseUrl: "",
    timeoutMs: 30000,
    maxReplyChars: 1200,
    piiMaskingEnabled: true,
    hasApiKey: true,
  },
  operation: {
    mode: "copilot",
    autoReplyMinConfidence: 0.85,
    copilotMinConfidence: 0.5,
    panicPaused: false,
    businessHours: {
      enabled: false,
      timezone: "America/Sao_Paulo",
      days: {},
      outsideBehavior: "copilot",
      outsideMessage: "",
    },
  },
  email: {
    enabled: false,
    address: "",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    smtpSecure: true,
    pollIntervalSeconds: 60,
    contactFilterMode: "registered_only",
    blocklist: [],
    remoteTriggerEnabled: false,
    hasPassword: false,
    hasRemoteTriggerPin: false,
  },
  whatsapp: {
    enabled: false,
    contactFilterMode: "registered_only",
    blocklist: [],
    ignoreGroups: true,
    ignoreBroadcasts: true,
    ignoreNewsletters: true,
    debounceMs: 4000,
    handoffPauseMinutes: 30,
    minDelayMs: 1200,
    maxDelayMs: 3500,
    sendComposing: true,
    maxMessagesPerMinute: 12,
    maxMessagesPerHour: 120,
    transcribeAudioEnabled: false,
    mobileApprovalEnabled: false,
    ownerPhone: "",
  },
  security: mockStatus.security,
  general: { language: "pt", theme: "light", defaultCountryCode: "BR" },
};

describe("App & TokenGate", () => {
  it("exibe TokenGate sem token e entra no Dashboard após autenticação", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith("/api/status")) {
          return { ok: true, json: async () => mockStatus };
        }
        if (url.endsWith("/api/settings")) {
          return { ok: true, json: async () => mockSettings };
        }
        if (url.endsWith("/api/audit/summary")) {
          return {
            ok: true,
            json: async () => ({
              totalCalls: 5,
              totalInputTokens: 1000,
              totalOutputTokens: 200,
              totalEstimatedCostUsd: 0.0012,
              guardrailBlocks: 1,
              simulationsCount: 2,
              byAction: {},
            }),
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    vi.stubGlobal(
      "WebSocket",
      class {
        onmessage: unknown = null;
        onclose: unknown = null;
        close() {}
      },
    );

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: /Acesso ao Servidor NewRome/i }),
    ).toBeInTheDocument();

    const tokenInput = screen.getByLabelText(/Token da API/i);
    await user.type(tokenInput, "valid-token");
    await user.click(screen.getByRole("button", { name: /Conectar/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Painel Geral" })).toBeInTheDocument();
    });
    expect(screen.getByText(/número dedicado/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Botão de Pânico/i })).toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});
