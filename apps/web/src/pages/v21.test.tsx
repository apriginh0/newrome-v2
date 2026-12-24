import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { ToastProvider } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { CasesPage } from "./CasesPage";
import { SettingsPage } from "./SettingsPage";

describe("v2.1 — Provedor CLI por Assinatura & Casos/Prazos/Tradutor", () => {
  it("SettingsPage aplica preset CLI por assinatura e mostra status das CLIs instaladas", async () => {
    const mockSettings = {
      ai: {
        provider: "openai" as const,
        model: "gpt-4o-mini",
        baseUrl: "",
        cliTool: "antigravity" as const,
        timeoutMs: 30000,
        maxReplyChars: 1200,
        piiMaskingEnabled: true,
        hasApiKey: false,
      },
      operation: {
        mode: "copilot" as const,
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
          outsideBehavior: "copilot" as const,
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
        contactFilterMode: "registered_only" as const,
        blocklist: [],
        remoteTriggerEnabled: false,
        hasPassword: false,
        hasRemoteTriggerPin: false,
      },
      whatsapp: {
        enabled: false,
        contactFilterMode: "registered_only" as const,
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
        storageBackend: "file",
        storageSecure: true,
        storageWarning: null,
      },
      general: {
        language: "pt" as const,
        theme: "light" as const,
        defaultCountryCode: "BR",
        hasDatajudApiKey: false,
      },
    };

    const api = {
      getSettings: vi.fn().mockResolvedValue(mockSettings),
      getDiagnosticLogs: vi.fn().mockResolvedValue({ entries: [] }),
      getCliToolsStatus: vi.fn().mockResolvedValue({
        tools: [
          {
            id: "claude",
            label: "Claude Code (Anthropic)",
            command: "claude",
            available: true,
            loginCommand: "claude login",
            subscriptionHint: "Claude Pro",
          },
        ],
      }),
      testAI: vi.fn().mockResolvedValue({ ok: true, message: "Connection successful" }),
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <SettingsPage api={api} onSettingsChanged={() => {}} />
      </ToastProvider>,
    );

    const claudePreset = await screen.findByRole("button", { name: /Claude \(Assinatura CLI\)/i });
    fireEvent.click(claudePreset);

    expect(await screen.findByText(/claude login/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Testar IA/i }));
    await waitFor(() => {
      expect(api.testAI).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "cli", cliTool: "claude", model: "default" }),
      );
    });
  });

  it("CasesPage exibe caso CNJ, traduz juridiquês e envia rascunho para o Copiloto", async () => {
    const translateMock = vi.fn().mockResolvedValue({
      originalText: "Conclusos para despacho",
      translatedText: "Olá, Maria! O juiz está analisando seu processo agora.",
      draftId: "draft-123",
      channel: "whatsapp",
    });

    const api = {
      listCases: vi.fn().mockResolvedValue([
        {
          id: "case-1",
          clientId: "cli-1",
          clientName: "Maria Silva",
          title: "Ação Indenizatória — Maria",
          cnjNumber: "0001234-56.2025.8.26.0100",
          court: "TJSP",
          datajudAlias: "api_publica_tjsp",
          area: "Cível",
          status: "active",
          opposingParty: "Banco X",
          notes: "Processo prioritário",
          lastMovementText: "Conclusos para despacho",
          lastMovementAt: "2026-12-20T12:00:00Z",
          pendingRemindersCount: 1,
          createdAt: "2026-12-01T10:00:00Z",
          updatedAt: "2026-12-20T12:00:00Z",
        },
      ]),
      listClients: vi.fn().mockResolvedValue([
        {
          id: "cli-1",
          name: "Maria Silva",
          email: "maria@example.com",
          whatsapp: "5511987654321",
          notes: null,
          createdAt: "2026-12-01T10:00:00Z",
          updatedAt: "2026-12-01T10:00:00Z",
        },
      ]),
      listUpcomingReminders: vi.fn().mockResolvedValue([
        {
          id: "rem-1",
          caseId: "case-1",
          caseTitle: "Ação Indenizatória — Maria",
          clientName: "Maria Silva",
          title: "Protocolar réplica",
          dueAt: "2026-12-28T12:00:00Z",
          kind: "deadline",
          notes: null,
          completed: false,
          completedAt: null,
          createdAt: "2026-12-20T10:00:00Z",
          updatedAt: "2026-12-20T10:00:00Z",
        },
      ]),
      listCaseReminders: vi.fn().mockResolvedValue([]),
      translateCaseMovement: translateMock,
    } as unknown as ApiClient;

    const onDraftCreated = vi.fn();
    render(
      <ToastProvider>
        <CasesPage api={api} onDraftCreated={onDraftCreated} />
      </ToastProvider>,
    );

    expect(
      await screen.findByRole("heading", { name: /Ação Indenizatória — Maria/i }),
    ).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Conclusos para despacho")).toBeInTheDocument();
    expect(screen.getAllByText(/0001234-56\.2025\.8\.26\.0100/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Traduzir e enviar ao Copiloto/i }));

    await waitFor(() => {
      expect(translateMock).toHaveBeenCalledWith("case-1", {
        movementText: "Conclusos para despacho",
        createCopilotDraft: true,
        channel: "whatsapp",
      });
      expect(onDraftCreated).toHaveBeenCalled();
    });
    expect(
      await screen.findByText(/Olá, Maria! O juiz está analisando seu processo agora\./i),
    ).toBeInTheDocument();
  });
});
