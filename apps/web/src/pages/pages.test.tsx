import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "../i18n";
import { ApiClient } from "../lib/api";
import { ClientsPage } from "./ClientsPage";
import { CopilotPage } from "./CopilotPage";
import { SettingsPage } from "./SettingsPage";
import { TemplatesPage } from "./TemplatesPage";

afterEach(() => {
  vi.unstubAllGlobals();
  void i18n.changeLanguage("pt");
});

function createClient() {
  return new ApiClient({ baseUrl: "http://127.0.0.1:3456", token: "tok" });
}

describe("Web pages core flows", () => {
  it("CopilotPage lista rascunho pendente e permite aprovar", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/approve")) {
        return { ok: true, json: async () => ({ id: "d1", status: "approved" }) };
      }
      return {
        ok: true,
        json: async () => [
          {
            id: "d1",
            conversationId: "c1",
            channel: "whatsapp",
            incomingMessageId: "m1",
            incomingText: "Qual o horário?",
            contactName: "Maria",
            contactAddress: "5511999998888@s.whatsapp.net",
            suggestedReply: "Atendemos das 9h às 18h.",
            editedReply: null,
            confidence: 0.9,
            action: "reply",
            reason: "Match",
            matchedGuidelineIds: [],
            status: "pending",
            approvalCode: "A1B2",
            createdAt: "2026-12-22T00:00:00Z",
            resolvedAt: null,
          },
        ],
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const onChanged = vi.fn();
    render(<CopilotPage api={createClient()} onChanged={onChanged} />);

    expect(await screen.findByText("Atendemos das 9h às 18h.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Aprovar e Enviar/i }));

    await waitFor(() => {
      expect(onChanged).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/drafts/d1/approve"),
      expect.anything(),
    );
  });

  it("ClientsPage cria cliente e recarrega lista", async () => {
    const user = userEvent.setup();
    const list: Array<{
      id: string;
      name: string;
      email: string;
      whatsapp: string;
      notes: null;
      createdAt: string;
      updatedAt: string;
    }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          const item = {
            id: "c1",
            name: "João Silva",
            email: "joao@ex.com",
            whatsapp: "5511988887777",
            notes: null,
            createdAt: "2026-12-22T00:00:00Z",
            updatedAt: "2026-12-22T00:00:00Z",
          };
          list.push(item);
          return { ok: true, json: async () => item };
        }
        return { ok: true, json: async () => list };
      }),
    );

    render(<ClientsPage api={createClient()} />);
    await user.type(screen.getByLabelText("Nome"), "João Silva");
    await user.type(screen.getByLabelText("E-mail"), "joao@ex.com");
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByText("João Silva")).toBeInTheDocument();
  });

  it("TemplatesPage exibe preview antes de disparar", async () => {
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
                triggerKey: "DIST",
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
        if (url.includes("/preview")) {
          return {
            ok: true,
            json: async () => ({ subject: "Aviso Ana", body: "Olá Ana" }),
          };
        }
        return { ok: true, json: async () => [] };
      }),
    );

    render(<TemplatesPage api={createClient()} />);
    const select = await screen.findByRole("combobox");
    await user.selectOptions(select, "t1");
    await user.click(screen.getByLabelText("Ana"));
    await user.click(screen.getByRole("button", { name: /Pré-visualizar/i }));

    expect(await screen.findByText("Aviso Ana")).toBeInTheDocument();
    expect(screen.getByText("Olá Ana")).toBeInTheDocument();
  });

  it("SettingsPage exibe aviso LGPD e troca idioma instantaneamente para inglês", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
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
            mode: "simulation",
            autoReplyMinConfidence: 0.85,
            copilotMinConfidence: 0.5,
            panicPaused: false,
            businessHours: {
              enabled: false,
              timezone: "UTC",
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
        }),
      }),
    );

    render(<SettingsPage api={createClient()} onSettingsChanged={vi.fn()} />);
    expect(await screen.findByText(/Aviso LGPD/i)).toBeInTheDocument();

    const langSelect = screen.getByLabelText("Idioma");
    await user.selectOptions(langSelect, "en");
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByText(/Privacy notice/i)).toBeInTheDocument();
  });
});
