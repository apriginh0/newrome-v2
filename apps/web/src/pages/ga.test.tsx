import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "../components/ToastProvider";
import i18n from "../i18n";
import { ApiClient, type ServerStatus } from "../lib/api";
import { AuditPage } from "./AuditPage";
import { ClientsPage } from "./ClientsPage";
import { CopilotPage } from "./CopilotPage";
import { DashboardPage } from "./DashboardPage";
import { SettingsPage } from "./SettingsPage";
import { TemplatesPage } from "./TemplatesPage";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  void i18n.changeLanguage("pt");
});

function createClient() {
  return new ApiClient({ baseUrl: "http://127.0.0.1:3456", token: "tok" });
}

describe("Plano v2.0 GA — Frentes 2 & 3 (Presets, Auditoria, LGPD, CSV, ROI e Anti-Ban Frio)", () => {
  it("SettingsPage aplica presets de 1 clique para Groq (IA) e Outlook (E-mail)", async () => {
    const user = userEvent.setup();
    const baseSettings = {
      ai: {
        provider: "openai",
        model: "gpt-4o-mini",
        baseUrl: "",
        timeoutMs: 30000,
        maxReplyChars: 1200,
        piiMaskingEnabled: true,
        hasApiKey: false,
      },
      operation: {
        mode: "simulation",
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
        maxMessagesPerDay: 500,
        transcribeAudioEnabled: false,
        mobileApprovalEnabled: false,
        ownerPhone: "",
      },
      security: {
        retentionDays: 90,
        storageBackend: "file_aes256_gcm",
        storageSecure: true,
        storageWarning: null,
      },
      general: { language: "pt", theme: "light", defaultCountryCode: "BR" },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/diagnostics/logs")) {
          return { ok: true, json: async () => ({ entries: [] }) };
        }
        return { ok: true, json: async () => baseSettings };
      }),
    );

    const onDirtyChange = vi.fn();
    render(
      <ToastProvider>
        <SettingsPage
          api={createClient()}
          onSettingsChanged={vi.fn()}
          onDirtyChange={onDirtyChange}
        />
      </ToastProvider>,
    );

    await user.click(await screen.findByRole("button", { name: "Groq" }));
    expect(screen.getByDisplayValue("https://api.groq.com/openai/v1")).toBeInTheDocument();
    expect(screen.getByDisplayValue("llama-3.3-70b-versatile")).toBeInTheDocument();
    expect(onDirtyChange).toHaveBeenCalledWith(true);

    await user.click(screen.getByRole("tab", { name: "E-mail" }));
    await user.click(screen.getByRole("button", { name: "Outlook / 365" }));
    expect(screen.getByDisplayValue("outlook.office365.com")).toBeInTheDocument();
    expect(screen.getByDisplayValue("smtp.office365.com")).toBeInTheDocument();
    expect(screen.getByText(/STARTTLS na porta 587/i)).toBeInTheDocument();
  });

  it("AuditPage filtra por bloqueios de guardrail e expande resposta simulada", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            id: "a1",
            conversationId: null,
            channel: "test",
            mode: "simulation",
            provider: "openai",
            model: "gpt-4o-mini",
            promptVersion: "v2.0",
            action: "reply",
            confidence: 0.95,
            reason: "Coberto pela regra",
            inputTokens: 100,
            outputTokens: 30,
            estimatedCostUsd: 0.0001,
            guardrailBlocked: false,
            guardrailReason: null,
            piiMasked: true,
            simulatedReply: "Resposta simulada completa aqui.",
            createdAt: "2026-12-22T12:00:00Z",
          },
          {
            id: "a2",
            conversationId: null,
            channel: "whatsapp",
            mode: "hybrid",
            provider: "openai",
            model: "gpt-4o-mini",
            promptVersion: "v2.0",
            action: "escalate",
            confidence: 0.5,
            reason: "Bloqueado por placeholder [CPF]",
            inputTokens: 90,
            outputTokens: 20,
            estimatedCostUsd: 0.0001,
            guardrailBlocked: true,
            guardrailReason: "leaked_pii_placeholder:[CPF]",
            piiMasked: true,
            simulatedReply: null,
            createdAt: "2026-12-22T12:10:00Z",
          },
        ],
      }),
    );

    render(
      <ToastProvider>
        <AuditPage api={createClient()} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Coberto pela regra")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Ver resposta simulada/i }));
    expect(screen.getByText("Resposta simulada completa aqui.")).toBeInTheDocument();

    // Filter guardrail blocks only
    await user.click(screen.getByLabelText(/Apenas travas de segurança/i));
    expect(screen.queryByText("Coberto pela regra")).not.toBeInTheDocument();
    expect(screen.getByText("Bloqueado por placeholder [CPF]")).toBeInTheDocument();
  });

  it("CopilotPage resolve títulos das orientações usadas e mostra contador de caracteres ao editar", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith("/api/guidelines")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "g-hours",
                title: "Horário oficial",
                question: "Horário?",
                answer: "9h às 18h.",
                category: null,
                enabled: true,
                createdAt: "",
                updatedAt: "",
              },
            ],
          };
        }
        if (url.endsWith("/api/settings")) {
          return { ok: true, json: async () => ({ ai: { maxReplyChars: 500 } }) };
        }
        return {
          ok: true,
          json: async () => [
            {
              id: "d1",
              conversationId: "c1",
              channel: "whatsapp",
              incomingMessageId: "m1",
              incomingText: "Horário?",
              contactName: "Julia",
              contactAddress: "5511988887777@s.whatsapp.net",
              suggestedReply: "Atendemos das 9h às 18h.",
              editedReply: null,
              confidence: 0.9,
              action: "reply",
              reason: "Match",
              matchedGuidelineIds: ["g-hours"],
              status: "pending",
              approvalCode: "C1D2",
              createdAt: "2026-12-22T00:00:00Z",
              resolvedAt: null,
            },
          ],
        };
      }),
    );

    render(
      <ToastProvider>
        <CopilotPage api={createClient()} onChanged={vi.fn()} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Horário oficial")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Editar e Enviar/i }));
    expect(screen.getByText("24 / 500")).toBeInTheDocument();
  });

  it("ClientsPage oferece expurgo LGPD no ConfirmModal e chama DELETE com purgeHistory=true", async () => {
    const user = userEvent.setup();
    const deleteUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.method === "DELETE") {
          deleteUrls.push(url);
          return {
            ok: true,
            json: async () => ({ deleted: true, purgedConversations: 2, purgedMessages: 14 }),
          };
        }
        return {
          ok: true,
          json: async () =>
            deleteUrls.length > 0
              ? []
              : [
                  {
                    id: "c-lgpd",
                    name: "Titular LGPD",
                    email: "titular@ex.com",
                    whatsapp: null,
                    notes: null,
                    createdAt: "",
                    updatedAt: "",
                  },
                ],
        };
      }),
    );

    render(
      <ToastProvider>
        <ClientsPage api={createClient()} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Titular LGPD")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await user.click(screen.getByLabelText(/Expurgar também conversas, mensagens, processos/i));
    const confirmBtns = screen.getAllByRole("button", { name: "Excluir" });
    await user.click(confirmBtns[confirmBtns.length - 1]!);

    await waitFor(() => {
      expect(deleteUrls).toHaveLength(1);
    });
    expect(deleteUrls[0]).toContain("purgeHistory=true");
  });

  it("TemplatesPage exibe alerta anti-ban no ConfirmModal quando há contatos WhatsApp frios", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith("/api/templates")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "t1",
                triggerKey: "AVISO",
                subject: "Aviso {CLIENTE}",
                body: "Olá {CLIENTE}",
                variables: ["CLIENTE"],
                createdAt: "",
                updatedAt: "",
              },
            ],
          };
        }
        if (url.endsWith("/api/clients")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "c-cold",
                name: "Contato Frio",
                email: null,
                whatsapp: "5511999991111",
                notes: null,
                createdAt: "",
                updatedAt: "",
              },
            ],
          };
        }
        if (url.endsWith("/api/templates/cold-check")) {
          return { ok: true, json: async () => ({ coldClientIds: ["c-cold"] }) };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    render(
      <ToastProvider>
        <TemplatesPage api={createClient()} />
      </ToastProvider>,
    );

    await user.selectOptions(await screen.findByRole("combobox"), "t1");
    await user.click(screen.getByLabelText(/whatsapp/i));
    await user.click(screen.getByLabelText("Contato Frio"));
    await user.click(screen.getByRole("button", { name: /Enviar Agora/i }));

    expect(
      await screen.findByText(/1 destinatário\(s\) de WhatsApp nunca interagiram antes/i),
    ).toBeInTheDocument();
  });

  it("DashboardPage exibe indicadores executivos de ROI (Resolvidos pela IA e Tempo economizado)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith("/api/audit/summary")) {
          return {
            ok: true,
            json: async () => ({
              totalCalls: 40,
              totalInputTokens: 20000,
              totalOutputTokens: 5000,
              totalEstimatedCostUsd: 0.006,
              guardrailBlocks: 1,
              simulationsCount: 5,
              byAction: { reply: 30 },
              autoRepliedCount: 20,
              copilotApprovedCount: 10,
              estimatedMinutesSaved: 80,
            }),
          };
        }
        if (url.endsWith("/api/settings")) {
          return {
            ok: true,
            json: async () => ({
              ai: { provider: "openai", model: "gpt-4o-mini", hasApiKey: true },
            }),
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    const status: ServerStatus = {
      version: "2.0.0-alpha",
      mode: "hybrid",
      panicPaused: false,
      pendingDraftsCount: 2,
      channels: {
        email: {
          channel: "email",
          status: "connected",
          lastError: null,
          connectedAt: "",
          updatedAt: "",
        },
        whatsapp: {
          channel: "whatsapp",
          status: "connected",
          lastError: null,
          connectedAt: "",
          updatedAt: "",
        },
      },
      security: {
        retentionDays: 90,
        storageBackend: "file_aes256_gcm",
        storageSecure: true,
        storageWarning: null,
      },
    };

    render(
      <ToastProvider>
        <DashboardPage
          api={createClient()}
          status={status}
          qrDataUrl={null}
          onRefreshStatus={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(await screen.findByText("30")).toBeInTheDocument();
    expect(screen.getByText("1.3 h")).toBeInTheDocument();
  });
});
