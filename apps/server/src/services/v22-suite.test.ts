import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateAiBaseUrl } from "../ai/provider-factory.js";
import { createFullServer, type FullServerContext } from "../runtime.js";
import { extractTextFromPdfBuffer, sanitizeDocumentFilename } from "./document-service.js";

describe("v2.2 Backend Suite — DJEN por OAB, DataJud Batch, Clipper, PDF/RAG Local e CRM Leads", () => {
  let ctx: FullServerContext;
  let tmpDir: string;
  const token = "v22-suite-test-token";
  const headers = {
    authorization: `Bearer ${token}`,
    host: "127.0.0.1:3456",
  };

  beforeAll(async () => {
    const mockFetch = (async (input: string | URL) => {
      const url = String(input);
      if (url.includes("comunicaapi.pje.jus.br")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              {
                id: "pub-999",
                numeroprocessocommascara: "0001234-56.2025.8.26.0100",
                siglaTribunal: "TJSP",
                data_disponibilizacao: "2026-12-23",
                tipoComunicacao: "Intimação",
                texto:
                  "Fica a parte autora intimada para manifestação em 15 dias sobre contestação.",
              },
            ],
          }),
        } as unknown as Response;
      }
      // DataJud mock
      return {
        ok: true,
        status: 200,
        json: async () => ({
          hits: {
            hits: [
              {
                _source: {
                  movimentos: [
                    { nome: "Decisão interlocutória proferida", dataHora: "2026-12-24T10:00:00Z" },
                  ],
                },
              },
            ],
          },
        }),
      } as unknown as Response;
    }) as typeof fetch;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-v22-suite-"));
    ctx = await createFullServer({
      dbPath: ":memory:",
      dataDir: tmpDir,
      authToken: token,
      logger: false,
      startQueueWorker: false,
      fetchFn: mockFetch,
      cliRunner: async ({ args, stdin }) => {
        const payload = stdin || args.join(" ");
        if (payload.includes("TRECHOS_DOCUMENTOS")) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: JSON.stringify({
              status: "SUCCESS",
              response: "Segundo o [DOC 1], a cláusula 4 prevê multa rescisória de 10%.",
            }),
          };
        }
        return {
          exitCode: 0,
          stderr: "",
          stdout: JSON.stringify({
            status: "SUCCESS",
            response: "Olá! O juiz intimou nosso escritório para responder à defesa em 15 dias.",
          }),
        };
      },
    });

    ctx.settingsService.updateSettings({
      ai: { provider: "cli", cliTool: "antigravity", model: "default" },
      general: {
        oabNumber: "123456",
        oabState: "SP",
        datajudApiKey: "public-test-key",
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("valida nomes de arquivos contra path traversal, executáveis e magic bytes de PDF", async () => {
    expect(sanitizeDocumentFilename("../../pasta/peticao.pdf")).toEqual({
      safeName: "peticao.pdf",
      extension: ".pdf",
    });
    expect(() => sanitizeDocumentFilename("fatura.exe")).toThrow(/Executable/);
    expect(() => sanitizeDocumentFilename("script.bat")).toThrow(/Executable/);
    expect(() => sanitizeDocumentFilename("foto.png")).toThrow(/Unsupported/);

    const fakePdf = Buffer.from("NOT_A_PDF_HEADER", "utf8");
    await expect(extractTextFromPdfBuffer(fakePdf)).rejects.toThrow(/magic bytes/);

    const validMinimalPdf = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<<>>\nstream\nBT (Clausula 4: multa de 10 por cento) Tj ET\nendstream\nendobj\n%%EOF",
      "latin1",
    );
    expect(await extractTextFromPdfBuffer(validMinimalPdf)).toContain(
      "Clausula 4: multa de 10 por cento",
    );
  });

  it("sincroniza DJEN por OAB, vincula ao caso CNJ, sincroniza DataJud em lote e recebe clip da extensão", async () => {
    const client = ctx.clientService.create({
      name: "Carlos Pereira",
      whatsapp: "+55 11 97777-6666",
    });
    const legalCase = ctx.caseService.createCase({
      clientId: client.id,
      title: "Indenizatória Carlos",
      cnjNumber: "00012345620258260100",
    });

    // 1. DJEN Sync by OAB
    const syncRes = await ctx.app.inject({
      method: "POST",
      url: "/api/djen/sync",
      headers,
      payload: {},
    });
    expect(syncRes.statusCode).toBe(200);
    const syncBody = syncRes.json() as {
      ok: boolean;
      inserted: number;
      linkedToCases: number;
    };
    expect(syncBody.ok).toBe(true);
    expect(syncBody.inserted).toBe(1);
    expect(syncBody.linkedToCases).toBe(1);

    // Deduplication check on second sync
    const syncRes2 = await ctx.app.inject({
      method: "POST",
      url: "/api/djen/sync",
      headers,
      payload: {},
    });
    expect((syncRes2.json() as { inserted: number }).inserted).toBe(0);

    const pubsRes = await ctx.app.inject({
      method: "GET",
      url: "/api/djen/publications",
      headers,
    });
    const pubs = pubsRes.json() as Array<{ id: string; caseId: string | null }>;
    expect(pubs).toHaveLength(1);
    expect(pubs[0]?.caseId).toBe(legalCase.id);

    // Translate DJEN publication directly into Copilot draft
    const transRes = await ctx.app.inject({
      method: "POST",
      url: `/api/djen/publications/${pubs[0]!.id}/translate`,
      headers,
      payload: { createCopilotDraft: true, channel: "whatsapp" },
    });
    expect(transRes.statusCode).toBe(200);
    expect((transRes.json() as { draftId: string | null }).draftId).toBeTruthy();

    // 2. DataJud batch sync
    const batchRes = await ctx.app.inject({
      method: "POST",
      url: "/api/cases/sync-datajud-batch",
      headers,
    });
    expect(batchRes.statusCode).toBe(200);
    const batchBody = batchRes.json() as { totalEligible: number; synced: number; updated: number };
    expect(batchBody.totalEligible).toBe(1);
    expect(batchBody.synced).toBe(1);
    expect(batchBody.updated).toBe(1);

    // 3. Browser Extension 1-click clip
    const clipRes = await ctx.app.inject({
      method: "POST",
      url: "/api/cases/clip",
      headers,
      payload: {
        sourceUrl: "https://esaj.tjsp.jus.br/cpopg/show.do",
        movementText: "Processo 0001234-56.2025.8.26.0100 — Audiência designada para 15/01/2027.",
        createCopilotDraft: true,
        channel: "whatsapp",
      },
    });
    expect(clipRes.statusCode).toBe(200);
    const clipBody = clipRes.json() as {
      caseId: string;
      caseCreated: boolean;
      draftId: string | null;
    };
    expect(clipBody.caseId).toBe(legalCase.id);
    expect(clipBody.caseCreated).toBe(false);
    expect(clipBody.draftId).toBeTruthy();
  });

  it("indexa PDF/texto no FTS5 e responde perguntas via RAG local citando fontes", async () => {
    const validPdf = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<<>>\nstream\nBT (Contrato de Honorarios - Clausula 4 multa rescisoria 10 porcento) Tj ET\nendstream\nendobj\n%%EOF",
      "latin1",
    );

    const createDoc = await ctx.app.inject({
      method: "POST",
      url: "/api/documents",
      headers,
      payload: {
        title: "Contrato de Honorários Padrão",
        filename: "contrato-honorarios.pdf",
        contentBase64: validPdf.toString("base64"),
        tags: ["honorarios", "contrato"],
      },
    });
    expect(createDoc.statusCode).toBe(201);

    const askRes = await ctx.app.inject({
      method: "POST",
      url: "/api/documents/ask",
      headers,
      payload: { question: "Qual o percentual de multa rescisória na cláusula 4?" },
    });
    expect(askRes.statusCode).toBe(200);
    const askBody = askRes.json() as {
      answer: string;
      sources: Array<{ title: string }>;
    };
    expect(askBody.answer).toContain("10%");
    expect(askBody.sources[0]?.title).toBe("Contrato de Honorários Padrão");

    // Tag & specific document filtering
    const otherDoc = await ctx.app.inject({
      method: "POST",
      url: "/api/documents",
      headers,
      payload: {
        title: "Parecer Previdenciário Rural",
        filename: "parecer-rural.txt",
        contentText:
          "Requisitos para aposentadoria rural por idade conforme jurisprudência do TRF5.",
        tags: ["previdenciario", "rural"],
      },
    });
    expect(otherDoc.statusCode).toBe(201);
    const otherDocId = (otherDoc.json() as { id: string }).id;

    const tagFiltered = await ctx.app.inject({
      method: "POST",
      url: "/api/documents/ask",
      headers,
      payload: {
        question: "Quais são os requisitos?",
        tags: ["previdenciario"],
      },
    });
    expect(tagFiltered.statusCode).toBe(200);
    const tagBody = tagFiltered.json() as { sources: Array<{ documentId: string; title: string }> };
    expect(tagBody.sources.every((s) => s.documentId === otherDocId)).toBe(true);

    const docFiltered = await ctx.app.inject({
      method: "POST",
      url: "/api/documents/ask",
      headers,
      payload: {
        question: "Resumo deste arquivo específico",
        documentIds: [otherDocId],
      },
    });
    expect(docFiltered.statusCode).toBe(200);
    const docBody = docFiltered.json() as { sources: Array<{ documentId: string }> };
    expect(docBody.sources).toHaveLength(1);
    expect(docBody.sources[0]?.documentId).toBe(otherDocId);
  });

  it("gerencia funil CRM de Leads e converte lead em Cliente + Caso em transação atômica", async () => {
    const createLead = await ctx.app.inject({
      method: "POST",
      url: "/api/leads",
      headers,
      payload: {
        name: "Ana Paula Lead",
        phone: "+55 11 96666-5555",
        email: "ana.lead@example.com",
        source: "whatsapp",
        area: "Família",
        urgency: "high",
        estimatedValueBrl: 4500,
        notes: "Busca divórcio consensual rápido.",
      },
    });
    expect(createLead.statusCode).toBe(201);
    const lead = createLead.json() as { id: string; stage: string };
    expect(lead.stage).toBe("new");

    // Move stage to proposal
    const moveRes = await ctx.app.inject({
      method: "PATCH",
      url: `/api/leads/${lead.id}`,
      headers,
      payload: { stage: "proposal" },
    });
    expect(moveRes.statusCode).toBe(200);
    expect((moveRes.json() as { stage: string }).stage).toBe("proposal");

    // Convert lead -> Client + initial Case
    const convertRes = await ctx.app.inject({
      method: "POST",
      url: `/api/leads/${lead.id}/convert`,
      headers,
      payload: { createInitialCase: true, caseTitle: "Divórcio Consensual — Ana Paula" },
    });
    expect(convertRes.statusCode).toBe(200);
    const convBody = convertRes.json() as {
      lead: { stage: string; clientId: string };
      clientId: string;
      caseId: string | null;
    };
    expect(convBody.lead.stage).toBe("won");
    expect(convBody.clientId).toBeTruthy();
    expect(convBody.caseId).toBeTruthy();
  });

  it("permite chrome-extension:// e token dedicado apenas em /api/cases/clip e bloqueia em outras rotas", async () => {
    const extCfgRes = await ctx.app.inject({
      method: "GET",
      url: "/api/extension/config",
      headers,
    });
    expect(extCfgRes.statusCode).toBe(200);
    const { token: clipToken } = extCfgRes.json() as { token: string };
    expect(clipToken.length).toBeGreaterThanOrEqual(32);

    const extOrigin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

    // Preflight OPTIONS on /api/cases/clip succeeds for extension origin
    const preflightRes = await ctx.app.inject({
      method: "OPTIONS",
      url: "/api/cases/clip",
      headers: {
        host: "127.0.0.1:3456",
        origin: extOrigin,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(preflightRes.statusCode).toBe(204);

    // POST /api/cases/clip with dedicated clipToken + chrome-extension:// origin succeeds
    const clipRes = await ctx.app.inject({
      method: "POST",
      url: "/api/cases/clip",
      headers: {
        host: "127.0.0.1:3456",
        origin: extOrigin,
        authorization: `Bearer ${clipToken}`,
      },
      payload: {
        movementText: "Despacho capturado via extensão com token dedicado.",
        createCopilotDraft: false,
      },
    });
    expect(clipRes.statusCode).toBe(200);

    // Same extension origin is strictly 403 on other routes (e.g., /api/clients)
    const blockedOriginRes = await ctx.app.inject({
      method: "GET",
      url: "/api/clients",
      headers: {
        host: "127.0.0.1:3456",
        origin: extOrigin,
        authorization: `Bearer ${token}`,
      },
    });
    expect(blockedOriginRes.statusCode).toBe(403);

    // Dedicated clipToken cannot access other API routes even with valid host/no origin
    const blockedTokenRes = await ctx.app.inject({
      method: "GET",
      url: "/api/clients",
      headers: {
        host: "127.0.0.1:3456",
        authorization: `Bearer ${clipToken}`,
      },
    });
    expect(blockedTokenRes.statusCode).toBe(401);

    // Token rotation invalidates old clip token
    const rotateRes = await ctx.app.inject({
      method: "POST",
      url: "/api/extension/token/rotate",
      headers,
    });
    expect(rotateRes.statusCode).toBe(200);
    const { token: newClipToken } = rotateRes.json() as { token: string };
    expect(newClipToken).not.toBe(clipToken);

    const oldTokenClip = await ctx.app.inject({
      method: "POST",
      url: "/api/cases/clip",
      headers: {
        host: "127.0.0.1:3456",
        origin: extOrigin,
        authorization: `Bearer ${clipToken}`,
      },
      payload: { movementText: "Token antigo deve falhar." },
    });
    expect(oldTokenClip.statusCode).toBe(401);
  });

  it("audita chamadas generatePlainText (RAG), bloqueia SSRF metadata, expurga documentos na LGPD e converte lead com telefone informal", async () => {
    // 1. Audit log was recorded for previous RAG/Translator calls
    const logs = ctx.aiEngine.listAuditLogs(50);
    expect(logs.some((l) => l.reason.startsWith("[RAG]"))).toBe(true);

    // 2. SSRF protection blocks cloud metadata always and private IPs in hosted tier
    expect(() => validateAiBaseUrl("http://169.254.169.254/latest/meta-data")).toThrow(
      /Blocked link-local or cloud metadata/,
    );
    expect(() => validateAiBaseUrl("http://metadata.google.internal/computeMetadata/v1")).toThrow(
      /Blocked link-local or cloud metadata/,
    );
    expect(() =>
      validateAiBaseUrl("http://127.0.0.1:11434/v1", { NEWROME_PLAN_TIER: "pro" }),
    ).toThrow(/Private\/loopback AI base URL/);
    expect(
      validateAiBaseUrl("http://127.0.0.1:11434/v1", { NEWROME_PLAN_TIER: "self_hosted" }),
    ).toBe("http://127.0.0.1:11434/v1");

    // 3. Lead with informal phone converts cleanly without 400 error
    const informalLead = ctx.leadService.create({
      name: "Marcos Informal",
      phone: "falar com secretaria ramal 42",
      notes: "Indicacao",
    });
    const converted = ctx.leadService.convertToClient(informalLead.id, {
      createInitialCase: true,
    });
    const createdClient = ctx.clientService.getById(converted.clientId);
    expect(createdClient?.notes).toContain("falar com secretaria ramal 42");

    // 4. LGPD dossier & full purge also cover case_documents + case_documents_fts + legal_cases + leads
    const doc = await ctx.documentService.create({
      title: "Petição Confidencial Marcos",
      filename: "peticao-marcos.txt",
      caseId: converted.caseId,
      clientId: converted.clientId,
      contentText: "Texto altamente sigiloso do processo de Marcos.",
      tags: ["sigilo"],
    });
    const dossier = ctx.clientService.exportDossier(converted.clientId);
    expect(dossier?.caseDocuments.length).toBe(1);
    expect(dossier?.leads.length).toBe(1);

    const purged = ctx.clientService.deleteAndPurgeHistory(converted.clientId);
    expect(purged.deleted).toBe(true);
    expect(purged.purgedDocuments).toBe(1);
    expect(purged.purgedCases).toBe(1);
    expect(purged.purgedLeads).toBe(1);
    expect(ctx.documentService.getById(doc.id)).toBeNull();
    const ftsLeft = ctx.db.all<{ document_id: string }>(
      "SELECT document_id FROM case_documents_fts WHERE document_id = ?",
      doc.id,
    );
    expect(ftsLeft).toHaveLength(0);

    // 5. Periodic DJEN syncIfDue respects interval window & exposes GET /api/djen/status
    const statusRes = await ctx.app.inject({
      method: "GET",
      url: "/api/djen/status",
      headers,
    });
    expect(statusRes.statusCode).toBe(200);
    const djenStatus = statusRes.json() as { lastOk: boolean | null; lastSyncAt: string | null };
    expect(djenStatus.lastOk).toBe(true);
    expect(djenStatus.lastSyncAt).toBeTruthy();

    const lastSyncMs = Date.parse(djenStatus.lastSyncAt!);
    const firstAuto = await ctx.djenService.syncIfDue(12, new Date(lastSyncMs + 2 * 3_600_000));
    expect(firstAuto).toBeNull(); // Already synced recently in earlier test!
    const nextDayAuto = await ctx.djenService.syncIfDue(12, new Date(lastSyncMs + 24 * 3_600_000));
    expect(nextDayAuto?.ok).toBe(true);

    // 6. P1 #6: Invalid non-ISO reminder date '31/12/2026' is rejected with 400
    const badCase = ctx.caseService.createCase({ title: "Caso Validação Data" });
    const badDateRes = await ctx.app.inject({
      method: "POST",
      url: `/api/cases/${badCase.id}/reminders`,
      headers,
      payload: { title: "Prazo inválido", dueAt: "31/12/2026", kind: "deadline" },
    });
    expect(badDateRes.statusCode).toBe(400);
  });
});
