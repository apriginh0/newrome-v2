import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { AIEngine } from "../ai/ai-engine.js";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { InjectedMasterKeyProvider, SecretStore } from "../security/secret-store.js";
import { CaseService, normalizeCnjNumber, resolveCourtFromCnj } from "./case-service.js";
import { ClientService } from "./client-service.js";
import { ConversationService } from "./conversation-service.js";
import { GuidelineService } from "./guideline-service.js";
import { OrchestratorService } from "./orchestrator-service.js";
import { SettingsService } from "./settings-service.js";

describe("CaseService — Casos CNJ, Prazos, DataJud e Tradutor de Juridiquês", () => {
  it("normaliza número CNJ e identifica tribunal e alias DataJud automaticamente", () => {
    const normalized = normalizeCnjNumber("00012345620258260100");
    expect(normalized).toBe("0001234-56.2025.8.26.0100");
    expect(resolveCourtFromCnj(normalized)).toEqual({
      court: "TJSP",
      datajudAlias: "api_publica_tjsp",
    });

    expect(resolveCourtFromCnj("5009999-11.2024.4.04.7100")).toEqual({
      court: "TRF4",
      datajudAlias: "api_publica_trf4",
    });

    expect(resolveCourtFromCnj("0010200-33.2025.5.02.0001")).toEqual({
      court: "TRT2",
      datajudAlias: "api_publica_trt2",
    });

    expect(() => normalizeCnjNumber("12345")).toThrow(/Invalid CNJ/);
  });

  it("gerencia casos, lembretes/prazos, sync DataJud e gera rascunho traduzido no Copiloto", async () => {
    const db = new NodeSqliteDriver(":memory:");
    try {
      runMigrations(db);
      const secretStore = new SecretStore(
        db,
        new InjectedMasterKeyProvider(crypto.randomBytes(32).toString("base64"), "test"),
      );
      const settingsService = new SettingsService(db, secretStore);
      const clientService = new ClientService(db, () => "BR");
      const guidelineService = new GuidelineService(db);
      const conversationService = new ConversationService(db);

      settingsService.updateSettings({
        ai: { provider: "cli", cliTool: "antigravity", model: "default" },
        general: { datajudApiKey: "public-test-key" },
      });

      const aiEngine = new AIEngine(db, settingsService, guidelineService, {
        cliRunner: async () => ({
          exitCode: 0,
          stderr: "",
          stdout:
            "Olá, Maria! O juiz recebeu o seu processo para análise (concluso para despacho). Assim que houver nova decisão, avisaremos você imediatamente.",
        }),
      });

      const events: string[] = [];
      const orchestrator = new OrchestratorService(
        db,
        settingsService,
        conversationService,
        aiEngine,
        (ev) => events.push(ev.type),
      );

      const mockFetch = (async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            hits: {
              hits: [
                {
                  _source: {
                    movimentos: [
                      { nome: "Conclusos para despacho", dataHora: "2026-12-20T14:30:00Z" },
                      { nome: "Juntada de petição", dataHora: "2026-12-10T09:00:00Z" },
                    ],
                  },
                },
              ],
            },
          }),
        }) as unknown as Response) as typeof fetch;

      const caseService = new CaseService(
        db,
        clientService,
        settingsService,
        aiEngine,
        conversationService,
        orchestrator,
        mockFetch,
      );

      const client = clientService.create({
        name: "Maria Silva",
        whatsapp: "+55 11 98765-4321",
        email: "maria@example.com",
      });

      const createdCase = caseService.createCase({
        clientId: client.id,
        title: "Ação de Indenização — Maria",
        cnjNumber: "00012345620258260100",
        area: "Cível",
        opposingParty: "Banco Exemplo S.A.",
      });

      expect(createdCase.court).toBe("TJSP");
      expect(createdCase.datajudAlias).toBe("api_publica_tjsp");

      const dueSoon = new Date(Date.now() + 2 * 86_400_000).toISOString();
      const reminder = caseService.createReminder(createdCase.id, {
        title: "Protocolar réplica",
        dueAt: dueSoon,
        kind: "deadline",
      });
      expect(reminder.completed).toBe(false);
      expect(caseService.listUpcomingReminders(7)).toHaveLength(1);

      const completed = caseService.updateReminder(reminder.id, { completed: true });
      expect(completed?.completed).toBe(true);
      expect(caseService.listUpcomingReminders(7)).toHaveLength(0);

      const syncRes = await caseService.syncWithDatajud(createdCase.id);
      expect(syncRes.ok).toBe(true);
      expect(syncRes.lastMovementText).toBe("Conclusos para despacho");
      expect(syncRes.totalMovementsFound).toBe(2);

      const translated = await caseService.translateMovement(createdCase.id, {
        createCopilotDraft: true,
        channel: "whatsapp",
      });
      expect(translated.translatedText).toContain("Olá, Maria!");
      expect(translated.draftId).toBeTruthy();
      expect(translated.channel).toBe("whatsapp");
      expect(events).toContain("draft:created");

      const drafts = orchestrator.listDrafts("pending");
      expect(drafts).toHaveLength(1);
      expect(drafts[0]?.suggestedReply).toContain("Olá, Maria!");
    } finally {
      db.close();
    }
  });
});
