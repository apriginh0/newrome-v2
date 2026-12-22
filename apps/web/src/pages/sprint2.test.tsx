import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "../i18n";
import { ToastProvider } from "../components/ToastProvider";
import { ApiClient, type ServerStatus } from "../lib/api";
import { ClientsPage } from "./ClientsPage";
import { ConversationsPage } from "./ConversationsPage";
import { DashboardPage } from "./DashboardPage";
import { GuidelinesPage } from "./GuidelinesPage";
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

describe("Sprint 2 Commercial UX & Flows", () => {
  it("ClientsPage exige confirmação no ConfirmModal antes de excluir", async () => {
    const user = userEvent.setup();
    const deleteCalls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.method === "DELETE") {
          deleteCalls.push(url);
          return { ok: true, json: async () => ({ deleted: true }) };
        }
        return {
          ok: true,
          json: async () =>
            deleteCalls.length > 0
              ? []
              : [
                  {
                    id: "c1",
                    name: "Maria Clara",
                    email: "maria@ex.com",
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

    expect(await screen.findByText("Maria Clara")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Excluir" }));

    // Modal should appear without having fired DELETE yet
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(deleteCalls).toHaveLength(0);

    // Cancel closes modal without deleting
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteCalls).toHaveLength(0);

    // Confirm triggers DELETE and shows toast
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    const confirmButtons = screen.getAllByRole("button", { name: "Excluir" });
    await user.click(confirmButtons[confirmButtons.length - 1]!);

    await waitFor(() => {
      expect(deleteCalls).toHaveLength(1);
    });
    expect(await screen.findByText("Cliente excluído.")).toBeInTheDocument();
  });

  it("GuidelinesPage permite editar orientação existente via PATCH", async () => {
    const user = userEvent.setup();
    const patchPayloads: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.method === "PATCH") {
          patchPayloads.push(JSON.parse(String(init.body)));
          return { ok: true, json: async () => ({ id: "g1" }) };
        }
        if (url.endsWith("/api/guidelines")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "g1",
                title: "Horário",
                question: "Qual o horário?",
                answer: "9h às 18h.",
                category: "Geral",
                enabled: true,
                createdAt: "",
                updatedAt: "",
              },
            ],
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    render(
      <ToastProvider>
        <GuidelinesPage api={createClient()} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Horário")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar" }));

    const answerField = screen.getByLabelText("Resposta autorizada");
    await user.clear(answerField);
    await user.type(answerField, "Atendemos das 8h às 19h.");
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(patchPayloads).toHaveLength(1);
    });
    expect(patchPayloads[0]).toMatchObject({ answer: "Atendemos das 8h às 19h." });
  });

  it("TemplatesPage permite editar template existente via PATCH", async () => {
    const user = userEvent.setup();
    const patchPayloads: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.method === "PATCH") {
          patchPayloads.push(JSON.parse(String(init.body)));
          return { ok: true, json: async () => ({ id: "t1" }) };
        }
        if (url.endsWith("/api/templates")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "t1",
                triggerKey: "PRAZO",
                subject: "Prazo {CLIENTE}",
                body: "Olá {CLIENTE}",
                variables: ["CLIENTE"],
                createdAt: "",
                updatedAt: "",
              },
            ],
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    render(
      <ToastProvider>
        <TemplatesPage api={createClient()} />
      </ToastProvider>,
    );

    expect(await screen.findByText("⚡ PRAZO")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const subjectField = screen.getByLabelText("Assunto");
    await user.clear(subjectField);
    await user.type(subjectField, "Novo Prazo {{CLIENTE}");
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(patchPayloads).toHaveLength(1);
    });
    expect(patchPayloads[0]).toMatchObject({ subject: "Novo Prazo {CLIENTE}" });
  });

  it("ConversationsPage envia resposta manual e exibe status de entrega queued/sent", async () => {
    const user = userEvent.setup();
    const replyCalls: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/api/conversations")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "conv1",
                channel: "whatsapp",
                externalId: "5511999998888@s.whatsapp.net",
                clientId: null,
                contactName: "Carlos",
                contactAddress: "5511999998888@s.whatsapp.net",
                humanPausedUntil: null,
                lastMessageAt: "2026-12-22T10:00:00Z",
                createdAt: "",
                updatedAt: "",
              },
            ],
          };
        }
        if (url.endsWith("/api/conversations/conv1/messages")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "m1",
                conversationId: "conv1",
                channel: "whatsapp",
                direction: "outbound",
                sender: "assistant",
                body: "Primeira resposta",
                mediaType: null,
                externalMessageId: null,
                isSimulation: false,
                deliveryStatus: "sent",
                createdAt: "",
              },
            ],
          };
        }
        if (url.endsWith("/api/conversations/conv1/reply") && init?.method === "POST") {
          replyCalls.push(JSON.parse(String(init.body)));
          return {
            ok: true,
            json: async () => ({
              id: "m2",
              conversationId: "conv1",
              channel: "whatsapp",
              direction: "outbound",
              sender: "human-manual",
              body: "Estou verificando agora!",
              mediaType: null,
              externalMessageId: null,
              isSimulation: false,
              deliveryStatus: "queued",
              queueItemId: "q1",
              createdAt: "",
            }),
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    render(
      <ToastProvider>
        <ConversationsPage api={createClient()} />
      </ToastProvider>,
    );

    await user.click(await screen.findByText("Carlos"));
    expect(await screen.findByText("Primeira resposta")).toBeInTheDocument();
    expect(screen.getByText("Enviado")).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Escreva uma resposta manual/i);
    await user.type(input, "Estou verificando agora!");
    await user.click(screen.getByRole("button", { name: /Enviar resposta/i }));

    await waitFor(() => {
      expect(replyCalls).toHaveLength(1);
    });
    expect(await screen.findByText("Estou verificando agora!")).toBeInTheDocument();
    expect(screen.getByText("Na fila")).toBeInTheDocument();
  });

  it("OnboardingCard no Dashboard carrega 3 orientações de exemplo em 1 clique", async () => {
    const user = userEvent.setup();
    const createdGuidelines: unknown[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/api/guidelines") && init?.method === "POST") {
          createdGuidelines.push(JSON.parse(String(init.body)));
          return { ok: true, json: async () => ({ id: `g-${createdGuidelines.length}` }) };
        }
        if (url.endsWith("/api/guidelines")) {
          return { ok: true, json: async () => createdGuidelines };
        }
        if (url.endsWith("/api/audit/summary")) {
          return {
            ok: true,
            json: async () => ({
              totalCalls: 0,
              totalInputTokens: 0,
              totalOutputTokens: 0,
              totalEstimatedCostUsd: 0,
              guardrailBlocks: 0,
              simulationsCount: 0,
              byAction: {},
            }),
          };
        }
        if (url.endsWith("/api/settings")) {
          return {
            ok: true,
            json: async () => ({
              ai: {
                provider: "openai",
                model: "gpt-4o-mini",
                baseUrl: "",
                timeoutMs: 30000,
                maxReplyChars: 1200,
                piiMaskingEnabled: true,
                hasApiKey: false,
              },
            }),
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    const status: ServerStatus = {
      version: "2.0.0-alpha",
      mode: "simulation",
      panicPaused: false,
      pendingDraftsCount: 0,
      channels: {
        email: {
          channel: "email",
          status: "stopped",
          lastError: null,
          connectedAt: null,
          updatedAt: "",
        },
        whatsapp: {
          channel: "whatsapp",
          status: "stopped",
          lastError: null,
          connectedAt: null,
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

    const sampleBtn = await screen.findByRole("button", {
      name: /Carregar 3 orientações de exemplo/i,
    });
    await user.click(sampleBtn);

    await waitFor(() => {
      expect(createdGuidelines).toHaveLength(3);
    });
    expect(
      await screen.findByText("3 orientações de exemplo criadas com sucesso."),
    ).toBeInTheDocument();
  });

  it("SettingsPage expõe horários por dia, portas IMAP/SMTP, país padrão e salva via PATCH", async () => {
    const user = userEvent.setup();
    const patchPayloads: unknown[] = [];

    const fullSettings = {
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
        mode: "hybrid",
        autoReplyMinConfidence: 0.85,
        copilotMinConfidence: 0.5,
        panicPaused: false,
        businessHours: {
          enabled: true,
          timezone: "America/Sao_Paulo",
          days: {
            "1": { enabled: true, start: "09:00", end: "18:00" },
          },
          outsideBehavior: "auto_reply_message",
          outsideMessage: "Voltamos amanhã.",
        },
      },
      email: {
        enabled: false,
        address: "office@ex.com",
        imapHost: "imap.gmail.com",
        imapPort: 993,
        imapSecure: true,
        smtpHost: "smtp.gmail.com",
        smtpPort: 465,
        smtpSecure: true,
        pollIntervalSeconds: 60,
        contactFilterMode: "registered_only",
        blocklist: ["spam@ex.com"],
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
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PATCH") {
          patchPayloads.push(JSON.parse(String(init.body)));
        }
        return { ok: true, json: async () => fullSettings };
      }),
    );

    render(
      <ToastProvider>
        <SettingsPage api={createClient()} onSettingsChanged={vi.fn()} />
      </ToastProvider>,
    );

    expect(await screen.findByDisplayValue("America/Sao_Paulo")).toBeInTheDocument();
    expect(screen.getByText("Segunda")).toBeInTheDocument();

    // Navigate to Email tab and expand Advanced options to inspect IMAP port
    await user.click(screen.getByRole("tab", { name: "E-mail" }));
    await user.click(screen.getByText("Opções avançadas"));
    expect(screen.getByDisplayValue("993")).toBeInTheDocument();

    // Navigate to Security & Backup tab to inspect defaultCountryCode
    await user.click(screen.getByRole("tab", { name: "Segurança e Backup" }));
    expect(screen.getByDisplayValue("BR")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(patchPayloads).toHaveLength(1);
    });
    expect(patchPayloads[0]).toMatchObject({
      email: expect.objectContaining({ imapPort: 993, smtpPort: 465, blocklist: ["spam@ex.com"] }),
      whatsapp: expect.objectContaining({ maxMessagesPerHour: 120, ignoreNewsletters: true }),
      general: expect.objectContaining({ defaultCountryCode: "BR" }),
    });
  });
});
