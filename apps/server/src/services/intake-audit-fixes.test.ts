import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { validateReply } from "../ai/post-validator.js";
import { createFullServer, type FullServerContext } from "../runtime.js";
import { generateSimpleContractPdf } from "./simple-pdf.js";

/**
 * Builds a minimal standards-compliant ZIP archive containing a single deflated entry
 * (used to test real OOXML `.docx` extraction with `word/document.xml` and zero external deps).
 */
function buildMinimalZip(entryName: string, uncompressedContent: Buffer): Buffer {
  const nameBuf = Buffer.from(entryName, "utf8");
  const compressed = zlib.deflateRawSync(uncompressedContent);

  // Local file header (30 bytes + filename)
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0); // signature
  localHeader.writeUInt16LE(20, 4); // version needed
  localHeader.writeUInt16LE(0, 6); // flags
  localHeader.writeUInt16LE(8, 8); // compression = deflate (8)
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(uncompressedContent.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);

  const cdOffset = localHeader.length + nameBuf.length + compressed.length;

  // Central directory header (46 bytes + filename)
  const cdHeader = Buffer.alloc(46);
  cdHeader.writeUInt32LE(0x02014b50, 0); // signature
  cdHeader.writeUInt16LE(20, 4);
  cdHeader.writeUInt16LE(20, 6);
  cdHeader.writeUInt16LE(8, 10); // compression = deflate
  cdHeader.writeUInt32LE(compressed.length, 20);
  cdHeader.writeUInt32LE(uncompressedContent.length, 24);
  cdHeader.writeUInt16LE(nameBuf.length, 28);
  cdHeader.writeUInt32LE(0, 42); // local header offset = 0

  // End of central directory (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cdHeader.length + nameBuf.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([localHeader, nameBuf, compressed, cdHeader, nameBuf, eocd]);
}

describe("v2.4.0-pilot.1 Audit Regression Suite (P0, P1 & P2)", () => {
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

  async function bootServer() {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-v24-audit-"));
    tempDirs.push(tmp);
    const ctx = await createFullServer({
      dbPath: path.join(tmp, "test.db"),
      dataDir: tmp,
      authToken: "audit-token",
      startQueueWorker: false,
      queueSleepFn: async () => {},
      modelFactory: () => ({}) as never,
      generateDecision: async () => ({
        output: {
          action: "draft",
          confidence: 0.9,
          matchedGuidelineIds: [],
          replyText: "Olá! Como posso ajudar?",
          reason: "Teste auditoria",
        },
        inputTokens: 40,
        outputTokens: 15,
      }),
    });
    servers.push(ctx);
    return { ctx, tmp, headers: { authorization: "Bearer audit-token" } };
  }

  it("P0.1: aceita upload Base64 acima de 2 MB (ex.: PDF/foto de 2.4 MB) sem estourar HTTP 413", async () => {
    const { ctx, headers } = await bootServer();
    const client = ctx.clientService.create({ name: "Cliente Upload Grande" });
    const bigPdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n"),
      Buffer.alloc(2.4 * 1024 * 1024, 0x41),
      Buffer.from("\n%%EOF"),
    ]);

    const res = await ctx.app.inject({
      method: "POST",
      url: `/api/clients/${client.id}/files`,
      headers,
      payload: {
        filename: "laudo-alta-resolucao.pdf",
        mimeType: "application/pdf",
        contentBase64: bigPdf.toString("base64"),
      },
    });
    expect(res.statusCode).toBe(201);
    expect((res.json() as { sizeBytes: number }).sizeBytes).toBe(bigPdf.length);
  });

  it("P0.2: extrai texto limpo de contrato .docx (OOXML ZIP) e rejeita .doc binário legado", async () => {
    const { ctx, headers } = await bootServer();
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>CONTRATO DE HONORÁRIOS PREVIDENCIÁRIOS</w:t></w:r></w:p>
          <w:p><w:r><w:t>Cláusula 2ª: 30% no êxito &amp; mínimo de R$ 1.518,00.</w:t></w:r></w:p>
        </w:body>
      </w:document>`;
    const docxZip = buildMinimalZip("word/document.xml", Buffer.from(xml, "utf8"));

    const okRes = await ctx.app.inject({
      method: "POST",
      url: "/api/contracts",
      headers,
      payload: {
        title: "Contrato Word DOCX",
        area: "Previdenciário",
        filename: "contrato-previdenciario.docx",
        contentBase64: docxZip.toString("base64"),
      },
    });
    expect(okRes.statusCode).toBe(201);
    const created = okRes.json() as { extractedText: string; plainLanguageSummary: string };
    expect(created.extractedText).toContain("CONTRATO DE HONORÁRIOS PREVIDENCIÁRIOS");
    expect(created.extractedText).toContain("Cláusula 2ª: 30% no êxito & mínimo de R$ 1.518,00.");
    expect(created.extractedText).not.toContain("PK");

    // Legacy Word 97-2003 OLE2 binary (.doc) must be rejected cleanly with HTTP 400
    const ole2Doc = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
    const docRes = await ctx.app.inject({
      method: "POST",
      url: "/api/contracts",
      headers,
      payload: {
        title: "Contrato Antigo DOC",
        area: "Cível",
        filename: "antigo.doc",
        contentBase64: ole2Doc.toString("base64"),
      },
    });
    expect(docRes.statusCode).toBe(400);
  });

  it("P0.3: autoriza valores R$ do resumo do contrato no post-validator sem liberar valores inventados", () => {
    const contractAddon =
      "Resumo do contrato vinculado: Honorários de 30% no êxito, respeitando o mínimo de R$ 1.518,00 para auxílio-doença.";

    const allowed = validateReply(
      "No nosso contrato, você só paga 30% quando ganhar, com mínimo de R$ 1.518,00 para auxílio-doença.",
      [],
      1200,
      contractAddon,
    );
    expect(allowed.valid).toBe(true);

    const invented = validateReply(
      "Cobramos uma taxa adiantada de R$ 9.999,00 hoje.",
      [],
      1200,
      contractAddon,
    );
    expect(invented.valid).toBe(false);
    expect(invented.violations).toContain("unauthorized_amount:r$9.999,00");
  });

  it("P1.4 & P1.5: backup criptografado restaura os arquivos físicos em disco em outra pasta e bloqueia checklist cruzado", async () => {
    const { ctx, tmp, headers } = await bootServer();
    const clientA = ctx.clientService.create({ name: "Cliente A" });
    const clientB = ctx.clientService.create({ name: "Cliente B" });

    const itemB = ctx.clientFileVault.addChecklistItem({
      clientId: clientB.id,
      label: "Documento exclusivo de B",
    });

    // P1.5: Cross-owner checklistItemId must fail with HTTP 400
    const crossRes = await ctx.app.inject({
      method: "POST",
      url: `/api/clients/${clientA.id}/files`,
      headers,
      payload: {
        filename: "rg-a.pdf",
        mimeType: "application/pdf",
        contentBase64: Buffer.from("%PDF-1.4\nRG-CLIENTE-A\n%%EOF").toString("base64"),
        checklistItemId: itemB.id,
      },
    });
    expect(crossRes.statusCode).toBe(400);

    // Valid upload on Client A
    const pdfBytes = Buffer.from("%PDF-1.4\nCONTEUDO-FISICO-REAL-DO-COFRE\n%%EOF", "utf8");
    const uploadRes = await ctx.app.inject({
      method: "POST",
      url: `/api/clients/${clientA.id}/files`,
      headers,
      payload: {
        filename: "rg-cliente-a.pdf",
        mimeType: "application/pdf",
        contentBase64: pdfBytes.toString("base64"),
      },
    });
    expect(uploadRes.statusCode).toBe(201);
    const savedFile = uploadRes.json() as { id: string };

    // Export encrypted backup, then wipe the original dataDir completely!
    const envelope = ctx.backupService.exportEncrypted("backup-secret-pass-2026");
    await ctx.close();
    servers.pop();
    fs.rmSync(tmp, { recursive: true, force: true });

    // Restore into a completely separate clean machine directory
    const restoreDir = fs.mkdtempSync(path.join(os.tmpdir(), "newrome-v24-clean-machine-"));
    tempDirs.push(restoreDir);
    const restoredServer = await createFullServer({
      dbPath: path.join(restoreDir, "restored.db"),
      dataDir: restoreDir,
      authToken: "restored-token",
      startQueueWorker: false,
    });
    servers.push(restoredServer);

    const importStats = restoredServer.backupService.importEncrypted(
      "backup-secret-pass-2026",
      envelope,
    );
    expect(importStats.clientFiles).toBe(1);

    // Physical file must exist on disk and download with HTTP 200 and identical bytes!
    const downloadRes = await restoredServer.app.inject({
      method: "GET",
      url: `/api/files/${savedFile.id}/download`,
      headers: { authorization: "Bearer restored-token" },
    });
    expect(downloadRes.statusCode).toBe(200);
    expect(Buffer.compare(downloadRes.rawPayload, pdfBytes)).toBe(0);
  });

  it("P1.6 & P2.3: evita falsos positivos de palavras soltas/imagens avulsas e normaliza Unicode NFD/ligaduras no PDF", async () => {
    const { ctx } = await bootServer();
    ctx.settingsService.updateSettings({
      ai: { provider: "ollama", model: "newrome-juridico:8b" },
      operation: { mode: "copilot" },
    });

    // Generic message mentioning "empresa" and "banco" must NOT trigger a fake lead
    await ctx.orchestrator.handleInboundMessage({
      channel: "email",
      externalConversationId: "fornecedor@ti.com.br",
      externalMessageId: "msg-b2b-1",
      contactName: "Fornecedor TI",
      contactAddress: "fornecedor@ti.com.br",
      text: "Bom dia, somos uma empresa de software e enviamos os dados do banco para cadastro.",
      timestamp: new Date("2026-12-30T10:00:00Z"),
    });
    expect(ctx.leadService.list().length).toBe(0);

    // Standalone image without text from unknown contact must NOT create a lead
    await ctx.orchestrator.handleInboundMessage({
      channel: "whatsapp",
      externalConversationId: "5581988887777",
      externalMessageId: "msg-img-only",
      contactName: "Contato Desconhecido",
      contactAddress: "5581988887777@s.whatsapp.net",
      text: "",
      mediaType: "image",
      timestamp: new Date("2026-12-30T10:05:00Z"),
      attachments: [
        { filename: "bom-dia.jpg", mimeType: "image/jpeg", data: Buffer.from("jpeg-bytes") },
      ],
    });
    expect(ctx.leadService.list().length).toBe(0);

    // Specific legal phrase ("verbas rescisórias") DOES match Trabalhista and opens lead in triage
    await ctx.orchestrator.handleInboundMessage({
      channel: "whatsapp",
      externalConversationId: "5581977776666",
      externalMessageId: "msg-trab-1",
      contactName: "Carlos Trabalhador",
      contactAddress: "5581977776666@s.whatsapp.net",
      text: "Fui dispensado sem registro e não pagaram minhas verbas rescisórias.",
      timestamp: new Date("2026-12-30T10:10:00Z"),
    });
    const leads = ctx.leadService.list();
    expect(leads.length).toBe(1);
    expect(leads[0]?.area).toBe("Trabalhista");
    expect(leads[0]?.stage).toBe("triage");

    // P2.3: NFD decomposed accents + ﬁ/ﬂ ligatures + € symbol generate valid WinAnsi hex stream without corruption
    const nfdTitle = "Contrato Previdencia\u0301rio — Ofi\u0301cio ﬁnal ﬂex (€ 50)";
    const pdf = generateSimpleContractPdf(nfdTitle, nfdTitle);
    const pdfText = pdf.toString("latin1");
    expect(pdf.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(pdfText).toContain(
      Buffer.from("Previdenciário", "latin1").toString("hex").toUpperCase(),
    );
    expect(pdfText).toContain(
      Buffer.from("final flex (EUR 50)", "latin1").toString("hex").toUpperCase(),
    );
  });
});
