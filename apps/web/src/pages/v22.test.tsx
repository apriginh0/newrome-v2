import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import type { AppSettings } from "@newrome/shared";
import { ToastProvider } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { DjenSyncPanel } from "./cases/DjenSyncPanel";
import { ConversationsPage } from "./ConversationsPage";
import { CrmPage } from "./CrmPage";
import { DocumentsPage } from "./DocumentsPage";
import { SettingsPage } from "./SettingsPage";

describe("v2.2 Web UI — CRM Kanban, Documentos/RAG Local & Radar DJEN", () => {
  it("CrmPage renderiza funil Kanban e converte lead em cliente", async () => {
    const convertMock = vi.fn().mockResolvedValue({
      lead: { id: "lead-1", stage: "won", clientId: "cli-1" },
      clientId: "cli-1",
      caseId: "case-1",
    });

    const api = {
      listLeads: vi.fn().mockResolvedValue([
        {
          id: "lead-1",
          name: "Roberto Interessado",
          phone: "5511999990000",
          email: "roberto@example.com",
          source: "whatsapp",
          area: "Trabalhista",
          stage: "proposal",
          urgency: "high",
          estimatedValueBrl: 3500,
          notes: "Demissão sem justa causa",
          conversationId: null,
          clientId: null,
          createdAt: "2026-12-20T10:00:00Z",
          updatedAt: "2026-12-20T10:00:00Z",
        },
      ]),
      convertLead: convertMock,
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <CrmPage api={api} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Roberto Interessado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Converter em Cliente/i }));

    await waitFor(() => {
      expect(convertMock).toHaveBeenCalledWith("lead-1", { createInitialCase: true });
    });
  });

  it("DocumentsPage consulta RAG local e exibe resposta com fontes citadas e aviso de IA", async () => {
    const askMock = vi.fn().mockResolvedValue({
      answer: "Conforme o [DOC 1], a multa rescisória é de 10%.",
      sources: [
        {
          documentId: "doc-1",
          title: "Contrato Padrão",
          filename: "contrato.pdf",
          snippet: "Cláusula 4: multa de 10%.",
        },
      ],
    });

    const api = {
      listDocuments: vi.fn().mockResolvedValue([
        {
          id: "doc-1",
          caseId: null,
          caseTitle: null,
          clientId: null,
          title: "Contrato Padrão",
          filename: "contrato.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1024,
          tags: ["honorarios"],
          createdAt: "2026-12-20T10:00:00Z",
          updatedAt: "2026-12-20T10:00:00Z",
        },
      ]),
      listCases: vi.fn().mockResolvedValue([]),
      askDocuments: askMock,
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <DocumentsPage api={api} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Contrato Padrão")).toBeInTheDocument();
    expect(screen.getByText(/Conteúdo sugerido por IA/i)).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Qual a cláusula de multa/i);
    fireEvent.change(input, { target: { value: "Qual a multa rescisória?" } });
    fireEvent.click(screen.getByRole("button", { name: /Perguntar/i }));

    expect(
      await screen.findByText(/Conforme o \[DOC 1\], a multa rescisória é de 10%\./i),
    ).toBeInTheDocument();
    expect(screen.getByText(/\[DOC 1\] Contrato Padrão/i)).toBeInTheDocument();
  });

  it("DjenSyncPanel sincroniza publicações por OAB e traduz para o Copiloto", async () => {
    const syncMock = vi.fn().mockResolvedValue({
      ok: true,
      fetched: 1,
      inserted: 1,
      linkedToCases: 1,
      message: "1 nova publicação importada.",
    });
    const translateMock = vi.fn().mockResolvedValue({
      translatedText: "Olá! Houve publicação no seu processo.",
      draftId: "draft-99",
    });

    const api = {
      listDjenPublications: vi.fn().mockResolvedValue([
        {
          id: "pub-1",
          externalId: "ext-1",
          cnjNumber: "0001234-56.2025.8.26.0100",
          caseId: "case-1",
          caseTitle: "Ação Cível",
          court: "TJSP",
          publicationDate: "2026-12-24",
          summary: "[Intimação] Manifestar em 15 dias.",
          rawText: "Manifestar em 15 dias.",
          oabNumber: "123456",
          oabState: "SP",
          status: "new",
          createdAt: "2026-12-24T09:00:00Z",
        },
      ]),
      syncDjen: syncMock,
      translateDjenPublication: translateMock,
    } as unknown as ApiClient;

    const onDraftCreated = vi.fn();
    render(
      <ToastProvider>
        <DjenSyncPanel api={api} onChanged={() => {}} onDraftCreated={onDraftCreated} />
      </ToastProvider>,
    );

    expect(await screen.findByText(/Manifestar em 15 dias/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Consultar DJEN/i }));
    await waitFor(() => expect(syncMock).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /Traduzir → Copiloto/i }));
    await waitFor(() => {
      expect(translateMock).toHaveBeenCalledWith("pub-1", {
        createCopilotDraft: true,
        channel: "whatsapp",
      });
      expect(onDraftCreated).toHaveBeenCalled();
    });
  });

  it("CrmPage permite editar lead e ConversationsPage cria lead em 1 clique", async () => {
    const updateLeadMock = vi.fn().mockResolvedValue({ id: "lead-1" });
    const createLeadMock = vi.fn().mockResolvedValue({ id: "lead-new" });

    const crmApi = {
      listLeads: vi.fn().mockResolvedValue([
        {
          id: "lead-1",
          name: "Lead Editável",
          phone: "11999998888",
          email: null,
          source: "whatsapp",
          area: "Cível",
          stage: "new",
          urgency: "medium",
          estimatedValueBrl: 2000,
          notes: "Nota inicial",
          conversationId: null,
          clientId: null,
          createdAt: "2026-12-20T10:00:00Z",
          updatedAt: "2026-12-20T10:00:00Z",
        },
      ]),
      updateLead: updateLeadMock,
    } as unknown as ApiClient;

    const { unmount } = render(
      <ToastProvider>
        <CrmPage api={crmApi} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Lead Editável")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Editar/i }));
    const areaInput = screen.getByLabelText(/Área jurídica/i);
    fireEvent.change(areaInput, { target: { value: "Previdenciário" } });
    fireEvent.click(screen.getByRole("button", { name: /^Salvar$/i }));

    await waitFor(() => {
      expect(updateLeadMock).toHaveBeenCalledWith(
        "lead-1",
        expect.objectContaining({ area: "Previdenciário" }),
      );
    });
    unmount();

    const inboxApi = {
      listConversations: vi.fn().mockResolvedValue([
        {
          id: "conv-1",
          channel: "whatsapp",
          externalId: "5511977776666",
          clientId: null,
          contactName: "Contato Interessado",
          contactAddress: "5511977776666@s.whatsapp.net",
          lastSubject: null,
          humanPausedUntil: null,
          lastMessageAt: "2026-12-24T10:00:00Z",
          createdAt: "2026-12-24T10:00:00Z",
          updatedAt: "2026-12-24T10:00:00Z",
        },
      ]),
      getConversationMessages: vi.fn().mockResolvedValue([]),
      createLead: createLeadMock,
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <ConversationsPage api={inboxApi} initialConversationId="conv-1" />
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Enviar para Triagem/i }));
    await waitFor(() => {
      expect(createLeadMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Contato Interessado",
          source: "whatsapp",
          conversationId: "conv-1",
        }),
      );
    });
  });

  it("SettingsPage exibe abas modulares (IA com teto diário, WhatsApp, Segurança/Extensão MV3 e Diagnóstico)", async () => {
    const baseSettings: AppSettings = {
      ai: {
        provider: "openai",
        model: "gpt-4o-mini",
        baseUrl: "",
        cliTool: "antigravity",
        hasApiKey: true,
        timeoutMs: 30000,
        maxReplyChars: 1200,
        maxOutputTokens: 1024,
        dailyCostLimitUsd: 5,
        piiMaskingEnabled: true,
      },
      operation: {
        mode: "copilot",
        autoReplyMinConfidence: 0.85,
        copilotMinConfidence: 0.5,
        panicPaused: false,
        businessHours: {
          enabled: false,
          timezone: "America/Sao_Paulo",
          days: {
            "0": { enabled: false, start: "09:00", end: "18:00" },
            "1": { enabled: true, start: "09:00", end: "18:00" },
            "2": { enabled: true, start: "09:00", end: "18:00" },
            "3": { enabled: true, start: "09:00", end: "18:00" },
            "4": { enabled: true, start: "09:00", end: "18:00" },
            "5": { enabled: true, start: "09:00", end: "18:00" },
            "6": { enabled: false, start: "09:00", end: "13:00" },
          },
          outsideBehavior: "copilot",
          outsideMessage: "Fora do expediente",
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
        hasPassword: false,
        pollIntervalSeconds: 60,
        contactFilterMode: "registered_only",
        blocklist: [],
        remoteTriggerEnabled: false,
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
        storageBackend: "electron_safestorage",
        storageSecure: true,
        storageWarning: null,
      },
      general: {
        language: "pt",
        theme: "system",
        defaultCountryCode: "BR",
        hasDatajudApiKey: false,
        oabNumber: "123456",
        oabState: "SP",
      },
    };

    const rotateMock = vi.fn().mockResolvedValue({
      clipEndpoint: "/api/cases/clip",
      token: "rotated-clip-token-999",
    });
    const retentionMock = vi.fn().mockResolvedValue({
      deletedMessages: 3,
      deletedConversations: 1,
      deletedAuditLogs: 2,
      deletedDedupEntries: 0,
      cutoffIso: "2026-09-01T00:00:00Z",
    });

    const api = {
      getBaseUrl: () => "http://127.0.0.1:43210",
      getSettings: vi.fn().mockResolvedValue(baseSettings),
      getDiagnosticLogs: vi.fn().mockResolvedValue({ entries: [] }),
      getCliToolsStatus: vi.fn().mockResolvedValue({ tools: [] }),
      getExtensionConfig: vi.fn().mockResolvedValue({
        clipEndpoint: "/api/cases/clip",
        token: "initial-clip-token-123",
      }),
      rotateExtensionToken: rotateMock,
      runRetention: retentionMock,
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <SettingsPage api={api} onSettingsChanged={() => {}} />
      </ToastProvider>,
    );

    // AI tab exposes daily cost limit & max output tokens
    expect(await screen.findByText(/Teto diário de gasto IA/i)).toBeInTheDocument();

    // Switch to WhatsApp tab
    fireEvent.click(screen.getByRole("tab", { name: /WhatsApp/i }));
    expect(
      await screen.findByText(/WhatsApp \(Proteção Anti-bloqueio e Fluxo\)/i),
    ).toBeInTheDocument();

    // Switch to Security tab: verify Extension Clipper URL/token + rotate + localized retention
    fireEvent.click(screen.getByRole("tab", { name: /Segurança e Backup/i }));
    expect(await screen.findByDisplayValue("http://127.0.0.1:43210")).toBeInTheDocument();
    expect(await screen.findByDisplayValue("initial-clip-token-123")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Gerar novo token/i }));
    await waitFor(() => expect(rotateMock).toHaveBeenCalled());
    expect(await screen.findByDisplayValue("rotated-clip-token-999")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Executar Limpeza Agora/i }));
    expect(await screen.findByText(/Limpeza LGPD concluída/i)).toBeInTheDocument();

    // Switch to Diagnostics tab
    fireEvent.click(screen.getByRole("tab", { name: /Diagnóstico/i }));
    expect(await screen.findByText(/Diagnóstico e Suporte/i)).toBeInTheDocument();
  });
});
