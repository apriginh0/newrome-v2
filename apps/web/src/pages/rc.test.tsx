import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmModal } from "../components/ConfirmModal";
import { PanicBanner } from "../components/Banners";
import { ToastProvider } from "../components/ToastProvider";
import i18n from "../i18n";
import { ApiClient, type ServerStatus } from "../lib/api";
import { extractTemplateVariables, formatContactAddress } from "../lib/format";
import { ConversationsPage } from "./ConversationsPage";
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

describe("Release Candidate — Frente B (Inbox, Copiloto, Simulador e Templates)", () => {
  it("format helpers formatam JIDs brasileiros e extraem variáveis dinâmicas sem {CLIENTE}", () => {
    expect(formatContactAddress("5511999998888@s.whatsapp.net", "whatsapp")).toBe(
      "+55 (11) 99999-8888",
    );
    expect(formatContactAddress("maria@ex.com", "email")).toBe("maria@ex.com");
    expect(
      extractTemplateVariables(
        "Aviso {CLIENTE} - {PROCESSO}",
        "Olá {CLIENTE}, prazo {DATA} para {PROCESSO}.",
      ),
    ).toEqual(["PROCESSO", "DATA"]);
  });

  it("ConversationsPage exibe telefone formatado, badges de autoria (IA/Copiloto/Manual) e busca", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/messages")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "m1",
                conversationId: "c1",
                channel: "whatsapp",
                direction: "outbound",
                sender: "assistant",
                body: "Resposta automática",
                mediaType: null,
                externalMessageId: null,
                isSimulation: false,
                deliveryStatus: "sent",
                createdAt: "2026-12-22T12:00:00Z",
              },
              {
                id: "m2",
                conversationId: "c1",
                channel: "whatsapp",
                direction: "outbound",
                sender: "human-approved",
                body: "Resposta revisada",
                mediaType: null,
                externalMessageId: null,
                isSimulation: false,
                deliveryStatus: "sent",
                createdAt: "2026-12-22T12:05:00Z",
              },
              {
                id: "m3",
                conversationId: "c1",
                channel: "whatsapp",
                direction: "outbound",
                sender: "human-manual",
                body: "Resposta manual",
                mediaType: null,
                externalMessageId: null,
                isSimulation: false,
                deliveryStatus: "queued",
                createdAt: "2026-12-22T12:10:00Z",
              },
            ],
          };
        }
        return {
          ok: true,
          json: async () => [
            {
              id: "c1",
              channel: "whatsapp",
              externalId: "5511999998888",
              clientId: null,
              contactName: "Ana Paula",
              contactAddress: "5511999998888@s.whatsapp.net",
              lastSubject: null,
              humanPausedUntil: null,
              lastMessageAt: "2026-12-22T12:10:00Z",
              createdAt: "",
              updatedAt: "",
            },
          ],
        };
      }),
    );

    render(
      <ToastProvider>
        <ConversationsPage api={createClient()} initialConversationId="c1" />
      </ToastProvider>,
    );

    expect(await screen.findByText("Resposta automática")).toBeInTheDocument();
    expect(screen.getAllByText("+55 (11) 99999-8888").length).toBeGreaterThan(0);
    expect(screen.getByText("IA")).toBeInTheDocument();
    expect(screen.getByText("Copiloto")).toBeInTheDocument();
    expect(screen.getByText("Manual")).toBeInTheDocument();

    // Back button clears selection on mobile
    await user.click(screen.getByRole("button", { name: /Voltar às conversas/i }));
    expect(screen.getByText(/Selecione uma conversa/i)).toBeInTheDocument();
  });

  it("CopilotPage expande contexto da conversa e navega para a Inbox", async () => {
    const user = userEvent.setup();
    const onOpenConversation = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/conversations/conv-9/messages")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "m0",
                conversationId: "conv-9",
                channel: "whatsapp",
                direction: "inbound",
                sender: "client",
                body: "Mensagem anterior de contexto",
                mediaType: null,
                externalMessageId: null,
                isSimulation: false,
                deliveryStatus: "sent",
                createdAt: "2026-12-22T10:00:00Z",
              },
            ],
          };
        }
        return {
          ok: true,
          json: async () => [
            {
              id: "d9",
              conversationId: "conv-9",
              channel: "whatsapp",
              incomingMessageId: "m1",
              incomingText: "Pode ser na quinta?",
              contactName: "Lucas",
              contactAddress: "5511988887777@s.whatsapp.net",
              suggestedReply: "Sim, quinta às 14h está disponível.",
              editedReply: null,
              confidence: 0.72,
              action: "draft",
              reason: "Confirmar agenda",
              matchedGuidelineIds: [],
              status: "pending",
              approvalCode: "B9C1",
              createdAt: "2026-12-22T10:05:00Z",
              resolvedAt: null,
            },
          ],
        };
      }),
    );

    render(
      <ToastProvider>
        <CopilotPage
          api={createClient()}
          onChanged={vi.fn()}
          onOpenConversation={onOpenConversation}
        />
      </ToastProvider>,
    );

    expect(await screen.findByText(/DRAFT · 72%/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Ver contexto/i }));
    expect(await screen.findByText("Mensagem anterior de contexto")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Abrir na Caixa de Entrada/i }));
    expect(onOpenConversation).toHaveBeenCalledWith("conv-9");
  });

  it("TemplatesPage detecta variáveis dinâmicas {DATA}, envia no dispatch e exige ConfirmModal em lote", async () => {
    const user = userEvent.setup();
    const dispatchPayloads: unknown[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/api/templates")) {
          return {
            ok: true,
            json: async () => [
              {
                id: "t1",
                triggerKey: "AUDIENCIA",
                subject: "Audiência {CLIENTE}",
                body: "Olá {CLIENTE}, sua audiência será em {DATA}.",
                variables: ["CLIENTE", "DATA"],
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
                id: "c1",
                name: "Ana",
                email: "ana@ex.com",
                whatsapp: null,
                notes: null,
                createdAt: "",
                updatedAt: "",
              },
            ],
          };
        }
        if (url.includes("/dispatch") && init?.method === "POST") {
          dispatchPayloads.push(JSON.parse(String(init.body)));
          return { ok: true, json: async () => [] };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    render(
      <ToastProvider>
        <TemplatesPage api={createClient()} />
      </ToastProvider>,
    );

    const select = await screen.findByRole("combobox");
    await user.selectOptions(select, "t1");

    const dataInput = await screen.findByPlaceholderText(/Valor para DATA/i);
    await user.type(dataInput, "20/02/2027");
    await user.click(screen.getByRole("button", { name: /Selecionar todos/i }));
    await user.click(screen.getByRole("button", { name: /Enviar Agora/i }));

    // ConfirmModal blocks batch dispatch until user confirms
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(dispatchPayloads).toHaveLength(0);

    const dispatchButtons = screen.getAllByRole("button", { name: /Enviar Agora/i });
    await user.click(dispatchButtons[dispatchButtons.length - 1]!);

    await waitFor(() => {
      expect(dispatchPayloads).toHaveLength(1);
    });
    expect(dispatchPayloads[0]).toMatchObject({
      clientIds: ["c1"],
      channels: ["email"],
      variables: { DATA: "20/02/2027" },
    });
  });

  it("DashboardPage renderiza card estruturado com alerta de guardrail no Chat de Simulação", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith("/api/ai/chat")) {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              guardrailBlocked: true,
              decision: {
                action: "escalate",
                confidence: 0.4,
                replyText: null,
                reason: "Link não autorizado bloqueado.",
              },
            }),
          };
        }
        if (url.endsWith("/api/audit/summary")) {
          return {
            ok: true,
            json: async () => ({
              totalCalls: 1,
              totalInputTokens: 100,
              totalOutputTokens: 20,
              totalEstimatedCostUsd: 0.0001,
              guardrailBlocks: 1,
              simulationsCount: 1,
              byAction: {},
            }),
          };
        }
        if (url.endsWith("/api/settings")) {
          return {
            ok: true,
            json: async () => ({
              ai: { provider: "ollama", model: "llama3", baseUrl: "", hasApiKey: false },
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
          status: "connected",
          lastError: null,
          connectedAt: "",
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

    const input = await screen.findByPlaceholderText(/Digite uma pergunta/i);
    await user.type(input, "Me manda o link");
    await user.click(screen.getByRole("button", { name: /Simular/i }));

    expect(await screen.findByText("escalate")).toBeInTheDocument();
    expect(screen.getByText(/Trava de segurança acionada/i)).toBeInTheDocument();
    expect(screen.getByText("Link não autorizado bloqueado.")).toBeInTheDocument();
  });
});

describe("Release Candidate — Frente C (Configurações em abas, Dirty Bar, Topbar e A11y)", () => {
  it("SettingsPage usa abas, rótulos traduzidos e barra flutuante de alterações não salvas com Descartar", async () => {
    const user = userEvent.setup();
    const baseSettings = {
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

    render(
      <ToastProvider>
        <SettingsPage api={createClient()} onSettingsChanged={vi.fn()} />
      </ToastProvider>,
    );

    // Human-readable translated labels (not raw enum names)
    expect(await screen.findByText("Copiloto (aprovação humana)")).toBeInTheDocument();
    expect(screen.queryByText(/Você tem alterações não salvas/i)).not.toBeInTheDocument();

    // Edit model -> dirty bar appears
    const modelInput = screen.getByDisplayValue("gpt-4o-mini");
    await user.clear(modelInput);
    await user.type(modelInput, "gpt-4.1-mini");
    expect(await screen.findByText(/Você tem alterações não salvas/i)).toBeInTheDocument();

    // Discard reverts input and hides dirty bar
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByDisplayValue("gpt-4o-mini")).toBeInTheDocument();
    expect(screen.queryByText(/Você tem alterações não salvas/i)).not.toBeInTheDocument();
  });

  it("ConfirmModal move foco inicial para Cancelar e fecha com Escape; PanicBanner exibe modo e canais", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(
      <>
        <PanicBanner
          paused={false}
          mode="hybrid"
          channels={{
            email: {
              channel: "email",
              status: "connected",
              lastError: null,
              connectedAt: "",
              updatedAt: "",
            },
            whatsapp: {
              channel: "whatsapp",
              status: "stopped",
              lastError: null,
              connectedAt: null,
              updatedAt: "",
            },
          }}
          onToggle={vi.fn()}
        />
        <ConfirmModal
          open={true}
          title="Excluir item"
          message="Confirma exclusão?"
          onConfirm={vi.fn()}
          onCancel={onCancel}
        />
      </>,
    );

    expect(screen.getByText("Híbrido (automático + Copiloto)")).toBeInTheDocument();
    expect(screen.getByText(/E-mail: Conectado/i)).toBeInTheDocument();

    const cancelBtn = screen.getByRole("button", { name: "Cancelar" });
    expect(cancelBtn).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
