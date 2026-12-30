import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { extractText as extractPdfTextWithUnpdf } from "unpdf";
import type {
  ChannelType,
  ClientFile,
  ConfirmSignedContractRequest,
  ContractTemplate,
  CreateContractTemplate,
  CreateIntakePlaybook,
  IntakePlaybook,
  IntakeQuestion,
  Lead,
  LeadQualification,
  PendingDraft,
  PrepareContractProposalRequest,
  UpdateContractTemplate,
  UpdateIntakePlaybook,
  UpdateLeadQualificationRequest,
} from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import { ensureSecureDir, writeFileAtomic } from "../paths.js";
import {
  type ClientFileVaultService,
  DEFAULT_ESSENTIAL_CHECKLIST,
  sanitizeVaultFilename,
} from "./client-file-vault.js";
import type { ConversationService } from "./conversation-service.js";
import { FACTORY_INTAKE_PLAYBOOKS, fillContractTemplateText } from "./factory-intake-playbooks.js";
import type { LeadService } from "./lead-service.js";
import type { OrchestratorService } from "./orchestrator-service.js";
import { generateSimpleContractPdf } from "./simple-pdf.js";

interface ContractTemplateRow {
  id: string;
  title: string;
  area: string;
  description: string | null;
  filename: string | null;
  mime_type: string | null;
  size_bytes: number;
  relative_path: string | null;
  extracted_text: string;
  plain_language_summary: string;
  fillable_template_text: string | null;
  essential_checklist_json: string;
  active: number;
  created_at: string;
  updated_at: string;
}

interface PlaybookRow {
  id: string;
  slug: string;
  name: string;
  area: string;
  description: string | null;
  contract_template_id: string | null;
  trigger_keywords_json: string;
  questions_json: string;
  essential_checklist_json: string;
  enabled: number;
  is_system_default: number;
  created_at: string;
  updated_at: string;
}

function safeJsonArray<T>(raw: string | null | undefined, fallback: T[] = []): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function mapContract(row: ContractTemplateRow): ContractTemplate {
  return {
    id: row.id,
    title: row.title,
    area: row.area,
    description: row.description,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    hasOriginalFile: Boolean(row.relative_path),
    extractedText: row.extracted_text,
    plainLanguageSummary: row.plain_language_summary,
    fillableTemplateText: row.fillable_template_text,
    essentialChecklist: safeJsonArray<string>(row.essential_checklist_json, [
      ...DEFAULT_ESSENTIAL_CHECKLIST,
    ]),
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPlaybook(row: PlaybookRow): IntakePlaybook {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    area: row.area,
    description: row.description,
    contractTemplateId: row.contract_template_id,
    triggerKeywords: safeJsonArray<string>(row.trigger_keywords_json),
    questions: safeJsonArray<IntakeQuestion>(row.questions_json),
    essentialChecklist: safeJsonArray<string>(row.essential_checklist_json, [
      ...DEFAULT_ESSENTIAL_CHECKLIST,
    ]),
    enabled: row.enabled === 1,
    isSystemDefault: row.is_system_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeForKeywordMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function buildFallbackPlainSummary(title: string, extractedText: string): string {
  const lines = extractedText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const keyClauses = lines.filter((l) =>
    /cl[áa]usula|honor[áa]rio|%|sal[áa]rio|despesa|distrato|meu inss|objeto/i.test(l),
  );
  const snippet = (keyClauses.length > 0 ? keyClauses.slice(0, 12) : lines.slice(0, 10)).join("\n");
  return snippet
    ? `Resumo das condições previstas no contrato "${title}":\n${snippet}`
    : `Condições padrão definidas no contrato "${title}" do escritório.`;
}

async function extractTextFromContractBuffer(buffer: Buffer, extension: string): Promise<string> {
  if (extension === ".pdf") {
    try {
      const result = await extractPdfTextWithUnpdf(new Uint8Array(buffer), { mergePages: true });
      const text = typeof result.text === "string" ? result.text.trim() : "";
      if (text) return text;
    } catch {
      // Fall back to ASCII text scan if malformed PDF
    }
    return buffer
      .toString("latin1")
      .replace(/[^\x20-\x7E\xA0-\xFF\n\r]/g, " ")
      .trim()
      .slice(0, 60_000);
  }
  return buffer.toString("utf8").trim();
}

export class ContractIntakeService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly contractTemplatesDir: string,
    private readonly vault: ClientFileVaultService,
    private readonly leadService: LeadService,
    private readonly conversationService: ConversationService,
    private readonly orchestrator: OrchestratorService,
  ) {
    this.ensureFactoryPlaybooksSeeded();
  }

  private resolveTemplatePath(relativePath: string): string {
    const base = path.resolve(this.contractTemplatesDir);
    const target = path.resolve(base, relativePath);
    if (!target.startsWith(base + path.sep) && target !== base) {
      throw new Error(`Unsafe template path rejected: "${relativePath}"`);
    }
    return target;
  }

  // --- Contract Templates CRUD ---

  listContracts(): ContractTemplate[] {
    return this.db
      .all<ContractTemplateRow>(
        "SELECT * FROM contract_templates ORDER BY active DESC, updated_at DESC",
      )
      .map(mapContract);
  }

  getContractById(id: string): ContractTemplate | null {
    const row = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    return row ? mapContract(row) : null;
  }

  getContractFile(id: string): { contract: ContractTemplate; absolutePath: string } | null {
    const row = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    if (!row || !row.relative_path) return null;
    return {
      contract: mapContract(row),
      absolutePath: this.resolveTemplatePath(row.relative_path),
    };
  }

  async createContract(input: CreateContractTemplate): Promise<ContractTemplate> {
    const id = nanoid();
    const now = new Date().toISOString();
    let filename: string | null = null;
    let mimeType: string | null = null;
    let sizeBytes = 0;
    let relativePath: string | null = null;
    let extractedText = input.contentText?.trim() ?? "";

    if (input.contentBase64) {
      const buf = Buffer.from(input.contentBase64, "base64");
      if (buf.byteLength === 0) throw new Error("Contract file is empty");
      const {
        safeName,
        extension,
        mimeType: resolvedMime,
      } = sanitizeVaultFilename(
        input.filename || `${input.title}.pdf`,
        input.mimeType ?? undefined,
      );
      filename = safeName;
      mimeType = resolvedMime;
      sizeBytes = buf.byteLength;
      relativePath = `${id}_${safeName}`;
      const absPath = this.resolveTemplatePath(relativePath);
      ensureSecureDir(path.dirname(absPath));
      writeFileAtomic(absPath, buf, 0o600);
      if (!extractedText) {
        extractedText = await extractTextFromContractBuffer(buf, extension);
      }
    }

    const plainLanguageSummary =
      input.plainLanguageSummary?.trim() || buildFallbackPlainSummary(input.title, extractedText);
    const essentialChecklist =
      input.essentialChecklist && input.essentialChecklist.length > 0
        ? input.essentialChecklist
        : [...DEFAULT_ESSENTIAL_CHECKLIST];

    this.db.run(
      `INSERT INTO contract_templates
       (id, title, area, description, filename, mime_type, size_bytes, relative_path, extracted_text,
        plain_language_summary, fillable_template_text, essential_checklist_json, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.title.trim(),
      input.area.trim(),
      input.description?.trim() || null,
      filename,
      mimeType,
      sizeBytes,
      relativePath,
      extractedText,
      plainLanguageSummary,
      input.fillableTemplateText?.trim() || extractedText || null,
      JSON.stringify(essentialChecklist),
      input.active === false ? 0 : 1,
      now,
      now,
    );

    const created = this.getContractById(id);
    if (!created) throw new Error("Failed to read created contract template");
    return created;
  }

  async updateContract(
    id: string,
    input: UpdateContractTemplate,
  ): Promise<ContractTemplate | null> {
    const existing = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    if (!existing) return null;

    let filename = existing.filename;
    let mimeType = existing.mime_type;
    let sizeBytes = existing.size_bytes;
    let relativePath = existing.relative_path;
    let extractedText =
      input.contentText !== undefined ? input.contentText.trim() : existing.extracted_text;

    if (input.contentBase64) {
      const buf = Buffer.from(input.contentBase64, "base64");
      const {
        safeName,
        extension,
        mimeType: resolvedMime,
      } = sanitizeVaultFilename(
        input.filename || existing.filename || `${input.title ?? existing.title}.pdf`,
        input.mimeType ?? undefined,
      );
      if (existing.relative_path) {
        try {
          const oldAbs = this.resolveTemplatePath(existing.relative_path);
          if (fs.existsSync(oldAbs)) fs.unlinkSync(oldAbs);
        } catch {
          // ignore
        }
      }
      filename = safeName;
      mimeType = resolvedMime;
      sizeBytes = buf.byteLength;
      relativePath = `${id}_${safeName}`;
      const absPath = this.resolveTemplatePath(relativePath);
      ensureSecureDir(path.dirname(absPath));
      writeFileAtomic(absPath, buf, 0o600);
      extractedText = await extractTextFromContractBuffer(buf, extension);
    }

    const nextTitle = input.title?.trim() ?? existing.title;
    const nextSummary =
      input.plainLanguageSummary !== undefined
        ? input.plainLanguageSummary.trim()
        : existing.plain_language_summary;

    this.db.run(
      `UPDATE contract_templates
       SET title = ?, area = ?, description = ?, filename = ?, mime_type = ?, size_bytes = ?,
           relative_path = ?, extracted_text = ?, plain_language_summary = ?,
           fillable_template_text = ?, essential_checklist_json = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      nextTitle,
      input.area?.trim() ?? existing.area,
      input.description !== undefined ? input.description?.trim() || null : existing.description,
      filename,
      mimeType,
      sizeBytes,
      relativePath,
      extractedText,
      nextSummary,
      input.fillableTemplateText !== undefined
        ? input.fillableTemplateText?.trim() || null
        : existing.fillable_template_text,
      input.essentialChecklist
        ? JSON.stringify(input.essentialChecklist)
        : existing.essential_checklist_json,
      input.active !== undefined ? (input.active ? 1 : 0) : existing.active,
      new Date().toISOString(),
      id,
    );

    return this.getContractById(id);
  }

  deleteContract(id: string): boolean {
    const existing = this.db.get<ContractTemplateRow>(
      "SELECT * FROM contract_templates WHERE id = ?",
      id,
    );
    if (!existing) return false;
    if (existing.relative_path) {
      try {
        const abs = this.resolveTemplatePath(existing.relative_path);
        if (fs.existsSync(abs)) fs.unlinkSync(abs);
      } catch {
        // ignore
      }
    }
    return this.db.run("DELETE FROM contract_templates WHERE id = ?", id).changes > 0;
  }

  // --- Factory & Custom Intake Playbooks ---

  ensureFactoryPlaybooksSeeded(): void {
    const existing = this.db.get<{ cnt: number }>("SELECT count(*) as cnt FROM intake_playbooks");
    if ((existing?.cnt ?? 0) > 0) return;
    this.seedMissingFactoryPlaybooks();
  }

  seedMissingFactoryPlaybooks(): IntakePlaybook[] {
    const now = new Date().toISOString();
    for (const seed of FACTORY_INTAKE_PLAYBOOKS) {
      const exists = this.db.get<{ id: string }>(
        "SELECT id FROM intake_playbooks WHERE slug = ?",
        seed.slug,
      );
      if (exists) continue;
      this.db.run(
        `INSERT INTO intake_playbooks
         (id, slug, name, area, description, contract_template_id, trigger_keywords_json, questions_json,
          essential_checklist_json, enabled, is_system_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 1, 1, ?, ?)`,
        nanoid(),
        seed.slug,
        seed.name,
        seed.area,
        seed.description,
        JSON.stringify(seed.triggerKeywords),
        JSON.stringify(seed.questions),
        JSON.stringify(seed.essentialChecklist),
        now,
        now,
      );
    }
    return this.listPlaybooks();
  }

  listPlaybooks(): IntakePlaybook[] {
    return this.db
      .all<PlaybookRow>("SELECT * FROM intake_playbooks ORDER BY is_system_default DESC, name ASC")
      .map(mapPlaybook);
  }

  getPlaybookById(id: string): IntakePlaybook | null {
    const row = this.db.get<PlaybookRow>("SELECT * FROM intake_playbooks WHERE id = ?", id);
    return row ? mapPlaybook(row) : null;
  }

  createPlaybook(input: CreateIntakePlaybook): IntakePlaybook {
    const id = nanoid();
    const now = new Date().toISOString();
    const baseSlug = normalizeForKeywordMatch(input.name)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    const slug = `${baseSlug || "roteiro"}-${id.slice(0, 6).toLowerCase()}`;

    this.db.run(
      `INSERT INTO intake_playbooks
       (id, slug, name, area, description, contract_template_id, trigger_keywords_json, questions_json,
        essential_checklist_json, enabled, is_system_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      id,
      slug,
      input.name.trim(),
      input.area.trim(),
      input.description?.trim() || null,
      input.contractTemplateId ?? null,
      JSON.stringify(input.triggerKeywords ?? []),
      JSON.stringify(input.questions),
      JSON.stringify(input.essentialChecklist ?? [...DEFAULT_ESSENTIAL_CHECKLIST]),
      input.enabled === false ? 0 : 1,
      now,
      now,
    );

    const created = this.getPlaybookById(id);
    if (!created) throw new Error("Failed to read created playbook");
    return created;
  }

  updatePlaybook(id: string, input: UpdateIntakePlaybook): IntakePlaybook | null {
    const existing = this.db.get<PlaybookRow>("SELECT * FROM intake_playbooks WHERE id = ?", id);
    if (!existing) return null;

    this.db.run(
      `UPDATE intake_playbooks
       SET name = ?, area = ?, description = ?, contract_template_id = ?, trigger_keywords_json = ?,
           questions_json = ?, essential_checklist_json = ?, enabled = ?, updated_at = ?
       WHERE id = ?`,
      input.name?.trim() ?? existing.name,
      input.area?.trim() ?? existing.area,
      input.description !== undefined ? input.description?.trim() || null : existing.description,
      input.contractTemplateId !== undefined
        ? input.contractTemplateId
        : existing.contract_template_id,
      input.triggerKeywords !== undefined
        ? JSON.stringify(input.triggerKeywords)
        : existing.trigger_keywords_json,
      input.questions !== undefined ? JSON.stringify(input.questions) : existing.questions_json,
      input.essentialChecklist !== undefined
        ? JSON.stringify(input.essentialChecklist)
        : existing.essential_checklist_json,
      input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled,
      new Date().toISOString(),
      id,
    );

    return this.getPlaybookById(id);
  }

  deletePlaybook(id: string): boolean {
    return this.db.run("DELETE FROM intake_playbooks WHERE id = ?", id).changes > 0;
  }

  matchPlaybookForText(text: string): IntakePlaybook | null {
    const normalized = normalizeForKeywordMatch(text);
    if (!normalized.trim()) return null;
    const playbooks = this.listPlaybooks().filter((p) => p.enabled);
    let best: { playbook: IntakePlaybook; score: number } | null = null;

    for (const pb of playbooks) {
      let score = 0;
      for (const kw of pb.triggerKeywords) {
        const cleanKw = normalizeForKeywordMatch(kw).trim();
        if (cleanKw && normalized.includes(cleanKw)) {
          score += cleanKw.length >= 6 ? 2 : 1;
        }
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { playbook: pb, score };
      }
    }
    return best?.playbook ?? null;
  }

  // --- Inbound Intake Hook (Attachments + Lead Stage Progression + Prompt Addon) ---

  processInboundForIntake(input: {
    conversationId: string;
    channel: ChannelType;
    contactName: string;
    contactAddress: string;
    clientId?: string | null;
    text: string;
    attachments?: Array<{ filename: string; mimeType: string; data: Buffer }>;
  }): { lead: Lead | null; savedFiles: ClientFile[]; promptAddon: string | null } {
    let lead = this.leadService.findByConversationId(input.conversationId);
    const matched = this.matchPlaybookForText(input.text);

    if (
      !lead &&
      (matched || (input.attachments && input.attachments.length > 0 && !input.clientId))
    ) {
      const phone = input.channel === "whatsapp" ? input.contactAddress.replace(/@.*/, "") : null;
      const email = input.channel === "email" ? input.contactAddress : null;
      lead = this.leadService.create({
        name: input.contactName || input.contactAddress,
        phone,
        email,
        source: input.channel,
        area: matched?.area ?? null,
        stage: matched ? "triage" : "new",
        urgency: "medium",
        conversationId: input.conversationId,
      });
      if (matched) {
        this.assignPlaybookToLead(lead.id, matched);
        lead = this.leadService.getById(lead.id);
      }
    } else if (lead && matched && !lead.playbookId) {
      this.assignPlaybookToLead(lead.id, matched);
      if (lead.stage === "new") {
        this.leadService.update(lead.id, { stage: "triage", area: matched.area });
      }
      lead = this.leadService.getById(lead.id);
    }

    // Store inbound attachments automatically into the client/lead local folder
    const savedFiles: ClientFile[] = [];
    if (input.attachments && input.attachments.length > 0) {
      const targetClientId = input.clientId ?? lead?.clientId ?? null;
      const targetLeadId = lead?.id ?? null;
      if (targetClientId || targetLeadId) {
        const isProposalStage = lead?.stage === "proposal";
        for (const att of input.attachments) {
          try {
            const category = isProposalStage ? "Possível Contrato Assinado" : "Documento Recebido";
            const saved = this.vault.saveFile({
              clientId: targetClientId,
              leadId: targetLeadId,
              conversationId: input.conversationId,
              category,
              filename: att.filename,
              mimeType: att.mimeType,
              data: att.data,
              origin: input.channel,
            });
            savedFiles.push(saved);
          } catch {
            // Skip unsupported or oversized attachments without blocking inbound message flow
          }
        }
      }
    }

    const promptAddon = lead ? this.buildIntakePromptAddon(lead) : null;
    return { lead, savedFiles, promptAddon };
  }

  private assignPlaybookToLead(leadId: string, playbook: IntakePlaybook): void {
    this.db.run(
      `UPDATE leads SET playbook_id = ?, contract_template_id = COALESCE(contract_template_id, ?),
       area = COALESCE(area, ?), updated_at = ? WHERE id = ?`,
      playbook.id,
      playbook.contractTemplateId,
      playbook.area,
      new Date().toISOString(),
      leadId,
    );
    const contract = playbook.contractTemplateId
      ? this.getContractById(playbook.contractTemplateId)
      : null;
    const essentials =
      contract && contract.essentialChecklist.length > 0
        ? contract.essentialChecklist
        : playbook.essentialChecklist.length > 0
          ? playbook.essentialChecklist
          : DEFAULT_ESSENTIAL_CHECKLIST;
    this.vault.ensureEssentialChecklist({ leadId }, essentials);
  }

  buildIntakePromptAddon(lead: Lead): string | null {
    if (lead.stage === "won" || lead.stage === "lost") return null;
    const playbook = lead.playbookId ? this.getPlaybookById(lead.playbookId) : null;
    const contractId = lead.contractTemplateId ?? playbook?.contractTemplateId ?? null;
    const contract = contractId ? this.getContractById(contractId) : null;

    if (!playbook && !contract) return null;

    const blocks: string[] = [
      "<<<ROTEIRO_TRIAGEM_E_CONTRATO_DO_ESCRITORIO>>>",
      `Etapa atual do cliente no Painel de Triagem: ${lead.stage}.`,
      "Regras obrigatórias de atendimento humanizado:",
      "- Faça 1 ou 2 perguntas por mensagem de forma natural, acolhedora e sem parecer formulário frio.",
      "- NUNCA invente valores, descontos ou condições fora do contrato cadastrado abaixo.",
      "- Ao explicar o contrato, traduza em linguagem simples e foque no que importa para o caso do cliente.",
      "- Só peça dados pessoais de qualificação (nome completo, estado civil, profissão, RG, CPF e endereço ou foto dos documentos) DEPOIS de entender o caso e o cliente concordar com as condições do contrato.",
    ];

    if (playbook) {
      const activeQuestions = playbook.questions
        .filter((q) => q.enabled)
        .sort((a, b) => a.order - b.order);
      if (activeQuestions.length > 0) {
        blocks.push(`\nRoteiro ativo (${playbook.name}):`);
        for (const q of activeQuestions) {
          blocks.push(`- [${q.phase}] ${q.prompt}`);
        }
      }
    }

    if (contract) {
      blocks.push(`\nContrato vinculado (${contract.title}):`);
      blocks.push(contract.plainLanguageSummary);
    }

    blocks.push("<<<FIM_ROTEIRO_TRIAGEM_E_CONTRATO_DO_ESCRITORIO>>>");
    return blocks.join("\n");
  }

  // --- Qualification Update, 10s Proposal Preparation & Signed Contract Closing ---

  updateLeadQualification(leadId: string, input: UpdateLeadQualificationRequest): Lead | null {
    const existing = this.leadService.getById(leadId);
    if (!existing) return null;

    const currentQual: LeadQualification = (() => {
      try {
        return existing.qualificationJson
          ? (JSON.parse(existing.qualificationJson) as LeadQualification)
          : {};
      } catch {
        return {};
      }
    })();

    const merged: LeadQualification = { ...currentQual, ...input.qualification };
    const nextPlaybookId =
      input.playbookId !== undefined ? input.playbookId : (existing.playbookId ?? null);
    let nextContractId =
      input.contractTemplateId !== undefined
        ? input.contractTemplateId
        : (existing.contractTemplateId ?? null);

    if (nextPlaybookId && !nextContractId) {
      const pb = this.getPlaybookById(nextPlaybookId);
      if (pb?.contractTemplateId) nextContractId = pb.contractTemplateId;
    }

    this.db.run(
      `UPDATE leads
       SET playbook_id = ?, contract_template_id = ?, qualification_json = ?, updated_at = ?
       WHERE id = ?`,
      nextPlaybookId,
      nextContractId,
      JSON.stringify(merged),
      new Date().toISOString(),
      leadId,
    );

    const essentials =
      nextContractId && this.getContractById(nextContractId)?.essentialChecklist.length
        ? this.getContractById(nextContractId)!.essentialChecklist
        : DEFAULT_ESSENTIAL_CHECKLIST;
    this.vault.ensureEssentialChecklist({ leadId, clientId: existing.clientId }, essentials);

    return this.leadService.getById(leadId);
  }

  prepareContractProposal(
    leadId: string,
    input: PrepareContractProposalRequest,
    actorName?: string | null,
  ): { lead: Lead; contractFile: ClientFile; draft: PendingDraft } {
    const lead = this.leadService.getById(leadId);
    if (!lead) throw new Error("Lead not found");

    const contractId = input.contractTemplateId ?? lead.contractTemplateId;
    if (!contractId) {
      throw new Error("Select a contract template before preparing the proposal");
    }
    const contract = this.getContractById(contractId);
    if (!contract) throw new Error("Contract template not found");

    const qualification: LeadQualification = (() => {
      try {
        return lead.qualificationJson
          ? (JSON.parse(lead.qualificationJson) as LeadQualification)
          : {};
      } catch {
        return {};
      }
    })();

    let pdfBuffer: Buffer;
    const slugName = (qualification.fullName || lead.name)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    const outFilename = `contrato-${slugName || lead.id}.pdf`;

    if (input.useOriginalPdf && contract.hasOriginalFile) {
      const orig = this.getContractFile(contract.id);
      if (!orig || !fs.existsSync(orig.absolutePath)) {
        throw new Error("Original contract PDF file not found on disk");
      }
      pdfBuffer = fs.readFileSync(orig.absolutePath);
    } else {
      const sourceText = contract.fillableTemplateText || contract.extractedText;
      if (!sourceText.trim()) {
        throw new Error("Contract template has no text content to generate a filled PDF");
      }
      const filledText = fillContractTemplateText({
        templateText: sourceText,
        qualification,
        fallbackName: lead.name,
        officeCity: input.officeCity,
      });
      pdfBuffer = generateSimpleContractPdf(contract.title, filledText);
    }

    const contractFile = this.vault.saveFile({
      clientId: lead.clientId,
      leadId: lead.id,
      conversationId: lead.conversationId,
      category: "Contrato Enviado",
      filename: outFilename,
      mimeType: "application/pdf",
      data: pdfBuffer,
      origin: "generated",
      notes: `Gerado a partir do modelo "${contract.title}"`,
    });

    // Ensure conversation exists so Copilot draft can be approved & sent with the contract PDF attached
    const targetChannel: ChannelType =
      input.channel ?? (lead.phone ? "whatsapp" : lead.email ? "email" : "whatsapp");
    let conversationId = lead.conversationId;
    if (!conversationId) {
      const addr =
        targetChannel === "email"
          ? lead.email?.trim() || `${lead.id}@manual.local`
          : lead.phone?.replace(/\D+/g, "") || lead.id;
      const conv = this.conversationService.upsertConversation({
        channel: targetChannel,
        externalId: addr,
        clientId: lead.clientId,
        contactName: qualification.fullName || lead.name,
        contactAddress: addr,
        lastSubject: `Contrato — ${contract.title}`,
      });
      conversationId = conv.id;
      this.db.run("UPDATE leads SET conversation_id = ? WHERE id = ?", conversationId, lead.id);
    }

    const clientDisplayName = qualification.fullName?.trim() || lead.name;
    const defaultMessage = [
      `Olá, ${clientDisplayName}!`,
      `Segue em anexo o ${contract.title} preparado para o seu caso.`,
      "",
      contract.plainLanguageSummary,
      "",
      "Para assinar, você pode:",
      "1) Imprimir, assinar à caneta e mandar uma foto nítida ou PDF escaneado por aqui;",
      "2) Assinar digitalmente (por exemplo via Gov.br) e nos devolver o PDF assinado; ou",
      "3) Passar no escritório para assinar pessoalmente.",
      "",
      "Fico à disposição para qualquer dúvida!",
    ].join("\n");

    const draft = this.orchestrator.createManualDraft({
      conversationId,
      channel: targetChannel,
      subject: targetChannel === "email" ? `Contrato de Honorários — ${contract.title}` : null,
      suggestedReply: input.customMessage?.trim() || defaultMessage,
      reason: `Proposta de contrato preparada (${contract.title}) — confirme a viabilidade do caso e clique em Aprovar e Enviar.`,
      attachmentFileId: contractFile.id,
      preparedByName: actorName ?? null,
    });

    this.db.run(
      `UPDATE leads SET stage = 'proposal', contract_template_id = ?, updated_at = ? WHERE id = ?`,
      contract.id,
      new Date().toISOString(),
      lead.id,
    );
    this.vault.ensureEssentialChecklist(
      { leadId: lead.id, clientId: lead.clientId },
      contract.essentialChecklist.length > 0
        ? contract.essentialChecklist
        : DEFAULT_ESSENTIAL_CHECKLIST,
    );

    const updatedLead = this.leadService.getById(lead.id)!;
    return { lead: updatedLead, contractFile, draft };
  }

  confirmSignedContract(
    leadId: string,
    input: ConfirmSignedContractRequest,
  ): { lead: Lead; clientId: string; caseId: string | null; signedFile: ClientFile | null } {
    const lead = this.leadService.getById(leadId);
    if (!lead) throw new Error("Lead not found");

    const contract = lead.contractTemplateId ? this.getContractById(lead.contractTemplateId) : null;
    const essentials =
      contract && contract.essentialChecklist.length > 0
        ? contract.essentialChecklist
        : DEFAULT_ESSENTIAL_CHECKLIST;

    this.vault.ensureEssentialChecklist({ leadId: lead.id, clientId: lead.clientId }, essentials);

    let signedFile: ClientFile | null = null;
    if (input.contentBase64) {
      const origin =
        input.signatureMethod === "in_person"
          ? "in_person"
          : input.signatureMethod === "whatsapp_photo"
            ? "whatsapp"
            : input.signatureMethod === "email_scan"
              ? "email"
              : "upload";
      signedFile = this.vault.saveFile({
        clientId: lead.clientId,
        leadId: lead.id,
        conversationId: lead.conversationId,
        category: "Contrato Assinado",
        filename: input.filename || `contrato-assinado-${lead.id}.pdf`,
        mimeType: input.mimeType,
        data: Buffer.from(input.contentBase64, "base64"),
        origin,
        notes: input.notes ?? null,
      });
    } else if (input.fileId) {
      signedFile = this.vault.updateFile(input.fileId, {
        category: "Contrato Assinado",
        status: "verified",
        notes: input.notes ?? undefined,
      });
    }

    // Mark "Contrato Assinado" checklist item as received or in_person
    const checklist = this.vault.listChecklist({ leadId: lead.id, clientId: lead.clientId });
    const contractItem =
      checklist.find((i) => i.label.toLowerCase().includes("contrato assinado")) ??
      this.vault.addChecklistItem({
        leadId: lead.id,
        clientId: lead.clientId,
        label: "Contrato Assinado",
        isEssential: true,
      });

    this.vault.updateChecklistItem(contractItem.id, {
      status: input.signatureMethod === "in_person" ? "in_person" : "received",
      fileId: signedFile?.id ?? contractItem.fileId,
      receivedOrigin:
        input.signatureMethod === "in_person"
          ? "in_person"
          : input.signatureMethod === "whatsapp_photo"
            ? "whatsapp"
            : input.signatureMethod === "email_scan"
              ? "email"
              : "upload",
      notes: input.notes ?? undefined,
    });

    const now = new Date().toISOString();
    this.db.run(
      "UPDATE leads SET signature_method = ?, signed_at = ?, updated_at = ? WHERE id = ?",
      input.signatureMethod,
      now,
      now,
      lead.id,
    );

    const converted = this.leadService.convertToClient(lead.id, {
      createInitialCase: input.createInitialCase ?? true,
    });

    // Migrate lead files & checklist items to the consolidated client folder
    this.vault.linkLeadAssetsToClient(lead.id, converted.clientId);

    const finalLead = this.leadService.getById(lead.id)!;
    return {
      lead: finalLead,
      clientId: converted.clientId,
      caseId: converted.caseId,
      signedFile,
    };
  }
}
