import fs from "node:fs";
import type {
  ChannelType,
  ClientFile,
  ConfirmSignedContractRequest,
  ContractTemplate,
  CreateContractTemplate,
  CreateIntakePlaybook,
  IntakePlaybook,
  Lead,
  LeadQualification,
  PendingDraft,
  PrepareContractProposalRequest,
  UpdateContractTemplate,
  UpdateIntakePlaybook,
  UpdateLeadQualificationRequest,
} from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import { type ClientFileVaultService, DEFAULT_ESSENTIAL_CHECKLIST } from "./client-file-vault.js";
import { ContractTemplateService } from "./contract-template-service.js";
import type { ConversationService } from "./conversation-service.js";
import { fillContractTemplateText } from "./factory-intake-playbooks.js";
import { IntakePlaybookService } from "./intake-playbook-service.js";
import type { LeadService } from "./lead-service.js";
import type { OrchestratorService } from "./orchestrator-service.js";
import { generateSimpleContractPdf } from "./simple-pdf.js";

export class ContractIntakeService {
  private readonly contracts: ContractTemplateService;
  private readonly playbooks: IntakePlaybookService;

  constructor(
    private readonly db: DatabaseDriver,
    contractTemplatesDir: string,
    private readonly vault: ClientFileVaultService,
    private readonly leadService: LeadService,
    private readonly conversationService: ConversationService,
    private readonly orchestrator: OrchestratorService,
  ) {
    this.contracts = new ContractTemplateService(db, contractTemplatesDir);
    this.playbooks = new IntakePlaybookService(db);
  }

  // --- Contract Templates Delegation ---

  listContracts(): ContractTemplate[] {
    return this.contracts.list();
  }
  getContractById(id: string): ContractTemplate | null {
    return this.contracts.getById(id);
  }
  getContractFile(id: string): { contract: ContractTemplate; absolutePath: string } | null {
    return this.contracts.getFile(id);
  }
  createContract(input: CreateContractTemplate): Promise<ContractTemplate> {
    return this.contracts.create(input);
  }
  updateContract(id: string, input: UpdateContractTemplate): Promise<ContractTemplate | null> {
    return this.contracts.update(id, input);
  }
  deleteContract(id: string): boolean {
    return this.contracts.delete(id);
  }

  // --- Playbooks Delegation ---

  seedMissingFactoryPlaybooks(): IntakePlaybook[] {
    return this.playbooks.seedMissingFactoryDefaults();
  }
  listPlaybooks(): IntakePlaybook[] {
    return this.playbooks.list();
  }
  getPlaybookById(id: string): IntakePlaybook | null {
    return this.playbooks.getById(id);
  }
  createPlaybook(input: CreateIntakePlaybook): IntakePlaybook {
    return this.playbooks.create(input);
  }
  updatePlaybook(id: string, input: UpdateIntakePlaybook): IntakePlaybook | null {
    return this.playbooks.update(id, input);
  }
  deletePlaybook(id: string): boolean {
    return this.playbooks.delete(id);
  }
  matchPlaybookForText(text: string): IntakePlaybook | null {
    return this.playbooks.matchForText(text);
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

    // Only auto-open a new triage lead when a legal playbook keyword actually matches
    // (avoids creating leads for random "good morning" images from unknown contacts).
    if (!lead && matched) {
      const phone = input.channel === "whatsapp" ? input.contactAddress.replace(/@.*/, "") : null;
      const email = input.channel === "email" ? input.contactAddress : null;
      lead = this.leadService.create({
        name: input.contactName || input.contactAddress,
        phone,
        email,
        source: input.channel,
        area: matched.area,
        stage: "triage",
        urgency: "medium",
        conversationId: input.conversationId,
      });
      this.assignPlaybookToLead(lead.id, matched);
      lead = this.leadService.getById(lead.id);
    } else if (lead && matched && !lead.playbookId) {
      this.assignPlaybookToLead(lead.id, matched);
      if (lead.stage === "new") {
        this.leadService.update(lead.id, { stage: "triage", area: matched.area });
      }
      lead = this.leadService.getById(lead.id);
    }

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
    const storedFiles = this.vault.listFiles({ leadId: lead.id, clientId: lead.clientId });

    if (!playbook && !contract && storedFiles.length === 0) return null;

    const blocks: string[] = [
      "<<<ROTEIRO_TRIAGEM_E_CONTRATO_DO_ESCRITORIO>>>",
      `Etapa atual do cliente no Painel de Triagem: ${lead.stage}.`,
      "Regras obrigatórias de atendimento humanizado:",
      "- Faça 1 ou 2 perguntas por mensagem de forma natural, acolhedora e sem parecer formulário frio.",
      "- NUNCA invente valores, descontos ou condições fora do contrato cadastrado abaixo.",
      "- Ao explicar o contrato, traduza em linguagem simples e foque no que importa para o caso do cliente.",
      "- Só peça dados pessoais de qualificação (nome completo, estado civil, profissão, RG, CPF e endereço ou foto dos documentos) DEPOIS de entender o caso e o cliente concordar com as condições do contrato.",
    ];

    if (storedFiles.length > 0) {
      const recentList = storedFiles
        .slice(0, 6)
        .map((f) => `${f.filename} (${f.category})`)
        .join(", ");
      blocks.push(`\nArquivos já recebidos e salvos na pasta deste cliente: ${recentList}.`);
    }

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

    const linkedCt = nextContractId ? this.getContractById(nextContractId) : null;
    const essentials =
      linkedCt && linkedCt.essentialChecklist.length > 0
        ? linkedCt.essentialChecklist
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

    return { lead: this.leadService.getById(lead.id)!, contractFile, draft };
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

    this.vault.linkLeadAssetsToClient(lead.id, converted.clientId);

    return {
      lead: this.leadService.getById(lead.id)!,
      clientId: converted.clientId,
      caseId: converted.caseId,
      signedFile,
    };
  }
}
