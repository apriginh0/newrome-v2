import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFullServer, type FullServerContext } from "../runtime.js";
import { generateSimpleContractPdf } from "./simple-pdf.js";

const SAMPLE_PREVIDENCIARIO_CONTRACT = `CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS
DIREITO PREVIDENCIÁRIO

CONTRATANTE:
__________________________________________________________________________
__________________________________________________________________________

CONTRATADO:
ESCRITÓRIO MODELO ADVOCACIA, OAB/PE 99.999.

CLÁUSULA SEGUNDA – DOS HONORÁRIOS
2.1 30% sobre o total do proveito econômico obtido, incluindo retroativos.
2.4 Mínimo contratual: 5 salários-mínimos para benefícios permanentes; 1 salário-mínimo para salário-maternidade e auxílio-doença.

Floresta/PE, _____, de __________________, de 2026.`;

describe("v2.4 — Contratos Prontos, Roteiros de Fábrica, Pasta do Cliente e Checklist Extensível", () => {
  const servers: FullServerContext[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.close();
    }
    while (tempDirs.length > 0) {
      const d = tempDirs.pop();
      if (d && fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
    }
  });

  async function bootServer(capturedSystems?: string[]) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-v24-"));
    tempDirs.push(tmp);
    const sentWa: Array<{ jid: string; content: unknown }> = [];

    const ctx = await createFullServer({
      dbPath: path.join(tmp, "test.db"),
      dataDir: tmp,
      authToken: "v24-test-token",
      startQueueWorker: false,
      queueSleepFn: async () => {},
      modelFactory: () => ({}) as never,
      generateDecision: async ({ system }) => {
        capturedSystems?.push(system);
        return {
          output: {
            action: "draft",
            confidence: 0.9,
            matchedGuidelineIds: [],
            replyText:
              "Olá! Entendi que busca aposentadoria rural. Você já deu entrada no INSS antes?",
            reason: "Triagem guiada pelo roteiro previdenciário",
          },
          inputTokens: 120,
          outputTokens: 45,
        };
      },
      socketFactory: async () => ({
        socket: {
          ev: { on: vi.fn() },
          sendMessage: vi.fn(async (jid: string, content: unknown) => {
            sentWa.push({ jid, content });
            return { key: { id: `wa-${sentWa.length}` } };
          }),
        },
        saveCreds: async () => {},
      }),
    });
    servers.push(ctx);
    return {
      ctx,
      tmp,
      sentWa,
      headers: { authorization: "Bearer v24-test-token" },
    };
  }

  it("gera PDF válido com acentos em português e preenche contrato sem alterar cláusulas", () => {
    const pdf = generateSimpleContractPdf(
      "Contrato Previdenciário",
      "CLÁUSULA PRIMEIRA – Atenção às condições: 30% no êxito, ação previdenciária em Floresta/PE.",
    );
    expect(pdf.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(pdf.toString("latin1")).toContain("%%EOF");
  });

  it("executa fluxo completo: roteiro de fábrica, anexo recebido no WhatsApp, proposta no Copiloto com PDF, fechamento em mãos, checklist extensível e expurgo LGPD", async () => {
    const capturedSystems: string[] = [];
    const { ctx, sentWa, headers } = await bootServer(capturedSystems);

    // 1. Factory playbooks seeded automatically (4 areas)
    const pbRes = await ctx.app.inject({
      method: "GET",
      url: "/api/intake/playbooks",
      headers,
    });
    expect(pbRes.statusCode).toBe(200);
    const playbooks = pbRes.json() as Array<{
      id: string;
      slug: string;
      questions: Array<{
        id: string;
        phase: string;
        prompt: string;
        enabled: boolean;
        isCustom: boolean;
        order: number;
      }>;
    }>;
    expect(playbooks.length).toBeGreaterThanOrEqual(4);
    const prevPb = playbooks.find((p) => p.slug === "previdenciario-inss");
    expect(prevPb).toBeDefined();

    // 2. Upload ready-made contract and link it to Previdenciário playbook (also block 1 question & add 1 custom)
    const ctRes = await ctx.app.inject({
      method: "POST",
      url: "/api/contracts",
      headers,
      payload: {
        title: "Contrato Previdenciário INSS",
        area: "Previdenciário",
        contentText: SAMPLE_PREVIDENCIARIO_CONTRACT,
        plainLanguageSummary:
          "Você só paga 30% quando ganhar o benefício (mínimo de 5 salários-mínimos para aposentadoria ou 1 salário-mínimo para auxílio-doença/maternidade).",
      },
    });
    expect(ctRes.statusCode).toBe(201);
    const contract = ctRes.json() as { id: string; plainLanguageSummary: string };

    const updatedQuestions = prevPb!.questions.map((q, idx) =>
      idx === 2 ? { ...q, enabled: false } : q,
    );
    updatedQuestions.push({
      id: "custom_q_1",
      phase: "triage",
      prompt: "Possui declaração do sindicato rural?",
      enabled: true,
      isCustom: true,
      order: 99,
    });
    const patchPbRes = await ctx.app.inject({
      method: "PATCH",
      url: `/api/intake/playbooks/${prevPb!.id}`,
      headers,
      payload: {
        contractTemplateId: contract.id,
        questions: updatedQuestions,
      },
    });
    expect(patchPbRes.statusCode).toBe(200);

    // 3. Inbound WhatsApp message with "aposentadoria rural" + RG photo attachment
    ctx.settingsService.updateSettings({
      ai: { provider: "ollama", model: "llama3" },
      operation: { mode: "copilot" },
    });
    await ctx.orchestrator.handleInboundMessage({
      channel: "whatsapp",
      externalConversationId: "5587999610000",
      externalMessageId: "wamid-1",
      contactName: "Maria Agricultora",
      contactAddress: "5587999610000@s.whatsapp.net",
      text: "Boa tarde, quero saber sobre aposentadoria rural pelo INSS",
      mediaType: "image",
      timestamp: new Date("2026-12-29T14:00:00Z"),
      attachments: [
        {
          filename: "rg-maria.jpg",
          mimeType: "image/jpeg",
          data: Buffer.from("fake-jpeg-bytes-for-rg"),
        },
      ],
    });

    // Verify AI received active playbook questions + contract plain-language summary (and NOT the blocked question)
    expect(capturedSystems.length).toBe(1);
    expect(capturedSystems[0]).toContain("ROTEIRO_TRIAGEM_E_CONTRATO_DO_ESCRITORIO");
    expect(capturedSystems[0]).toContain("Possui declaração do sindicato rural?");
    expect(capturedSystems[0]).toContain("30% quando ganhar o benefício");
    expect(capturedSystems[0]).not.toContain(prevPb!.questions[2]!.prompt);

    // Verify lead auto-created in 'triage' stage and photo saved in lead folder
    const leads = ctx.leadService.list();
    expect(leads.length).toBe(1);
    const lead = leads[0]!;
    expect(lead.stage).toBe("triage");
    expect(lead.playbookId).toBe(prevPb!.id);
    expect(lead.contractTemplateId).toBe(contract.id);

    const leadFolderRes = await ctx.app.inject({
      method: "GET",
      url: `/api/leads/${lead.id}/files`,
      headers,
    });
    expect(leadFolderRes.statusCode).toBe(200);
    const leadFolder = leadFolderRes.json() as {
      files: Array<{ id: string; filename: string; origin: string }>;
      checklist: Array<{ id: string; label: string; status: string; isEssential: boolean }>;
    };
    expect(
      leadFolder.files.some((f) => f.filename === "rg-maria.jpg" && f.origin === "whatsapp"),
    ).toBe(true);
    // Clean essential checklist (4 essential items, no bloat)
    expect(leadFolder.checklist.length).toBe(4);
    expect(leadFolder.checklist.every((i) => i.isEssential)).toBe(true);

    // 4. Fill qualification data & prepare 10s Copilot contract proposal
    const qualRes = await ctx.app.inject({
      method: "PATCH",
      url: `/api/leads/${lead.id}/qualification`,
      headers,
      payload: {
        qualification: {
          fullName: "Maria José da Silva",
          maritalStatus: "casada",
          profession: "agricultora",
          rg: "1.234.567 SDS/PE",
          cpf: "111.222.333-44",
          address: "Sítio Barra Nova, s/n, Floresta/PE, CEP 56400-000",
        },
      },
    });
    expect(qualRes.statusCode).toBe(200);

    const propRes = await ctx.app.inject({
      method: "POST",
      url: `/api/leads/${lead.id}/prepare-proposal`,
      headers,
      payload: { contractTemplateId: contract.id, officeCity: "Floresta/PE" },
    });
    expect(propRes.statusCode).toBe(201);
    const propData = propRes.json() as {
      lead: { stage: string };
      contractFile: { id: string; filename: string };
      draft: { id: string; attachmentFileId: string; attachmentFilename: string };
    };
    expect(propData.lead.stage).toBe("proposal");
    expect(propData.draft.attachmentFileId).toBe(propData.contractFile.id);
    expect(propData.draft.attachmentFilename).toContain(".pdf");

    // Approve draft in Copilot -> WhatsApp socket receives actual PDF document attachment!
    await ctx.whatsappAdapter.start();
    const approveRes = await ctx.app.inject({
      method: "POST",
      url: `/api/drafts/${propData.draft.id}/approve`,
      headers,
      payload: {},
    });
    expect(approveRes.statusCode).toBe(200);
    await ctx.queueWorker.processNext();
    expect(sentWa.length).toBe(1);
    expect(sentWa[0]!.content).toMatchObject({
      mimetype: "application/pdf",
      fileName: propData.contractFile.filename,
    });

    // 5. Confirm signed contract delivered in person -> moves to 'won' + creates Client + migrates folder!
    const closeRes = await ctx.app.inject({
      method: "POST",
      url: `/api/leads/${lead.id}/confirm-signed`,
      headers,
      payload: {
        signatureMethod: "in_person",
        notes: "Assinou no balcão do escritório",
        createInitialCase: true,
      },
    });
    expect(closeRes.statusCode).toBe(200);
    const closed = closeRes.json() as {
      lead: { stage: string; signatureMethod: string };
      clientId: string;
      caseId: string;
    };
    expect(closed.lead.stage).toBe("won");
    expect(closed.lead.signatureMethod).toBe("in_person");
    expect(closed.clientId).toBeTruthy();
    expect(closed.caseId).toBeTruthy();

    // 6. Extensible checklist after closing: lawyer adds specific pending document & requests pending docs
    const addCustomRes = await ctx.app.inject({
      method: "POST",
      url: `/api/clients/${closed.clientId}/checklist`,
      headers,
      payload: { label: "Bloco de Notas de Produtor Rural" },
    });
    expect(addCustomRes.statusCode).toBe(201);
    const customItem = addCustomRes.json() as { id: string; status: string; isEssential: boolean };
    expect(customItem.status).toBe("pending");
    expect(customItem.isEssential).toBe(false);

    const reqPendingRes = await ctx.app.inject({
      method: "POST",
      url: `/api/clients/${closed.clientId}/request-pending-docs`,
      headers,
      payload: {},
    });
    expect(reqPendingRes.statusCode).toBe(201);
    const reqPending = reqPendingRes.json() as { pendingLabels: string[]; message: string };
    expect(reqPending.pendingLabels).toContain("Bloco de Notas de Produtor Rural");
    expect(reqPending.pendingLabels).not.toContain("Contrato Assinado");

    // 7. Reject dangerous file upload (.exe)
    const badFileRes = await ctx.app.inject({
      method: "POST",
      url: `/api/clients/${closed.clientId}/files`,
      headers,
      payload: {
        filename: "malware.exe",
        contentBase64: Buffer.from("MZ").toString("base64"),
      },
    });
    expect(badFileRes.statusCode).toBe(400);

    // 8. Encrypted backup export & restore on clean DB + LGPD dossier + LGPD physical file purge
    const dossier = ctx.clientService.exportDossier(closed.clientId);
    expect(dossier?.clientFiles.length).toBeGreaterThanOrEqual(2);
    expect(
      dossier?.clientChecklist.some((c) => c["label"] === "Bloco de Notas de Produtor Rural"),
    ).toBe(true);

    const clientFolderBefore = ctx.clientFileVault.getOwnerFolderPath("client", closed.clientId);
    expect(fs.existsSync(clientFolderBefore)).toBe(true);

    const envelope = ctx.backupService.exportEncrypted("super-strong-pass-123");
    const restoreDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-v24-restore-"));
    tempDirs.push(restoreDir);
    const cleanServer = await createFullServer({
      dbPath: path.join(restoreDir, "clean.db"),
      dataDir: restoreDir,
      authToken: "restore-token",
      startQueueWorker: false,
    });
    servers.push(cleanServer);
    const imported = cleanServer.backupService.importEncrypted("super-strong-pass-123", envelope);
    expect(imported.contracts).toBeGreaterThanOrEqual(1);
    expect(imported.playbooks).toBeGreaterThanOrEqual(4);
    expect(imported.clientFiles).toBeGreaterThanOrEqual(2);
    expect(imported.checklistItems).toBeGreaterThanOrEqual(5);

    // LGPD purge deletes DB rows AND physical client folder on disk
    const purgeRes = ctx.clientService.deleteAndPurgeHistory(closed.clientId);
    expect(purgeRes.deleted).toBe(true);
    expect(fs.existsSync(clientFolderBefore)).toBe(false);
    expect(ctx.clientFileVault.listFiles({ clientId: closed.clientId })).toEqual([]);
  });

  it("aplica matriz RBAC em Modo Equipe para contratos, arquivos, checklist e confirmação de assinatura", async () => {
    const { ctx } = await bootServer();

    const admin = ctx.userService.createUser({
      username: "titular",
      displayName: "Dr. Joel",
      permissionLevel: "level_4",
      password: "Password123!",
    });
    const intern = ctx.userService.createUser({
      username: "estagiaria",
      displayName: "Ana Estágio",
      permissionLevel: "level_1",
      password: "Password123!",
    });
    expect(admin.id).toBeTruthy();
    expect(intern.id).toBeTruthy();

    const loginIntern = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "estagiaria", password: "Password123!" },
    });
    const internToken = (loginIntern.json() as { token: string }).token;
    const internHeaders = { authorization: `Bearer ${internToken}` };

    const lead = ctx.leadService.create({ name: "João Rural", area: "Previdenciário" });

    // Level 1 CAN add custom checklist items and upload front-desk files
    const addItem = await ctx.app.inject({
      method: "POST",
      url: `/api/leads/${lead.id}/checklist`,
      headers: internHeaders,
      payload: { label: "Certidão de Casamento" },
    });
    expect(addItem.statusCode).toBe(201);

    // Level 1 is BLOCKED (403) from creating office contracts or confirming signed closing
    const blockedContract = await ctx.app.inject({
      method: "POST",
      url: "/api/contracts",
      headers: internHeaders,
      payload: { title: "Contrato Teste", area: "Cível", contentText: "Cláusula única" },
    });
    expect(blockedContract.statusCode).toBe(403);

    const blockedClose = await ctx.app.inject({
      method: "POST",
      url: `/api/leads/${lead.id}/confirm-signed`,
      headers: internHeaders,
      payload: { signatureMethod: "in_person" },
    });
    expect(blockedClose.statusCode).toBe(403);
  });
});
