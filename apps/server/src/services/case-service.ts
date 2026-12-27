import { nanoid } from "nanoid";
import type {
  CaseReminder,
  CaseReminderKind,
  ChannelType,
  CreateCaseReminder,
  CreateLegalCase,
  DatajudSyncResult,
  LegalCase,
  LegalCaseStatus,
  TranslateMovementRequest,
  TranslateMovementResponse,
  UpdateCaseReminder,
  UpdateLegalCase,
} from "@newrome/shared";
import type { AIEngine } from "../ai/ai-engine.js";
import { toWhatsappJid } from "../channels/whatsapp/jid-utils.js";
import type { DatabaseDriver } from "../db/driver.js";
import type { ClientService } from "./client-service.js";
import type { ConversationService } from "./conversation-service.js";
import type { OrchestratorService } from "./orchestrator-service.js";
import { SECRET_NAMES, type SettingsService } from "./settings-service.js";

const STATE_COURTS: Record<string, { name: string; alias: string }> = {
  "01": { name: "TJAC", alias: "api_publica_tjac" },
  "02": { name: "TJAL", alias: "api_publica_tjal" },
  "03": { name: "TJAP", alias: "api_publica_tjap" },
  "04": { name: "TJAM", alias: "api_publica_tjam" },
  "05": { name: "TJBA", alias: "api_publica_tjba" },
  "06": { name: "TJCE", alias: "api_publica_tjce" },
  "07": { name: "TJDFT", alias: "api_publica_tjdft" },
  "08": { name: "TJES", alias: "api_publica_tjes" },
  "09": { name: "TJGO", alias: "api_publica_tjgo" },
  "10": { name: "TJMA", alias: "api_publica_tjma" },
  "11": { name: "TJMT", alias: "api_publica_tjmt" },
  "12": { name: "TJMS", alias: "api_publica_tjms" },
  "13": { name: "TJMG", alias: "api_publica_tjmg" },
  "14": { name: "TJPA", alias: "api_publica_tjpa" },
  "15": { name: "TJPB", alias: "api_publica_tjpb" },
  "16": { name: "TJPR", alias: "api_publica_tjpr" },
  "17": { name: "TJPE", alias: "api_publica_tjpe" },
  "18": { name: "TJPI", alias: "api_publica_tjpi" },
  "19": { name: "TJRJ", alias: "api_publica_tjrj" },
  "20": { name: "TJRN", alias: "api_publica_tjrn" },
  "21": { name: "TJRS", alias: "api_publica_tjrs" },
  "22": { name: "TJRO", alias: "api_publica_tjro" },
  "23": { name: "TJRR", alias: "api_publica_tjrr" },
  "24": { name: "TJSC", alias: "api_publica_tjsc" },
  "25": { name: "TJSE", alias: "api_publica_tjse" },
  "26": { name: "TJSP", alias: "api_publica_tjsp" },
  "27": { name: "TJTO", alias: "api_publica_tjto" },
};

export function normalizeCnjNumber(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  const digits = raw.replace(/\D+/g, "");
  if (digits.length !== 20) {
    throw new Error(`Invalid CNJ process number (expected 20 digits): "${raw}"`);
  }
  return `${digits.slice(0, 7)}-${digits.slice(7, 9)}.${digits.slice(9, 13)}.${digits.slice(13, 14)}.${digits.slice(14, 16)}.${digits.slice(16, 20)}`;
}

export function resolveCourtFromCnj(
  cnjNumber: string | null | undefined,
): { court: string; datajudAlias: string } | null {
  if (!cnjNumber) return null;
  const digits = cnjNumber.replace(/\D+/g, "");
  if (digits.length !== 20) return null;

  const justice = digits.slice(13, 14);
  const tribunal = digits.slice(14, 16);
  const trNum = Number(tribunal);

  if (justice === "1") return { court: "STF", datajudAlias: "api_publica_stf" };
  if (justice === "3") return { court: "STJ", datajudAlias: "api_publica_stj" };
  if (justice === "4" && trNum >= 1 && trNum <= 6) {
    return { court: `TRF${trNum}`, datajudAlias: `api_publica_trf${trNum}` };
  }
  if (justice === "5" && trNum >= 1 && trNum <= 24) {
    return { court: `TRT${trNum}`, datajudAlias: `api_publica_trt${trNum}` };
  }
  if (justice === "8") {
    const state = STATE_COURTS[tribunal];
    if (state) {
      return { court: state.name, datajudAlias: state.alias };
    }
  }
  return null;
}

interface LegalCaseRow {
  id: string;
  client_id: string | null;
  client_name?: string | null;
  title: string;
  cnj_number: string | null;
  court: string | null;
  datajud_alias: string | null;
  area: string | null;
  status: LegalCaseStatus;
  opposing_party: string | null;
  notes: string | null;
  last_movement_text: string | null;
  last_movement_at: string | null;
  pending_reminders_count?: number;
  created_at: string;
  updated_at: string;
}

interface CaseReminderRow {
  id: string;
  case_id: string;
  case_title?: string;
  client_name?: string | null;
  title: string;
  due_at: string;
  kind: CaseReminderKind;
  notes: string | null;
  completed: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapCase(row: LegalCaseRow): LegalCase {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name ?? null,
    title: row.title,
    cnjNumber: row.cnj_number,
    court: row.court,
    datajudAlias: row.datajud_alias,
    area: row.area,
    status: row.status,
    opposingParty: row.opposing_party,
    notes: row.notes,
    lastMovementText: row.last_movement_text,
    lastMovementAt: row.last_movement_at,
    pendingRemindersCount: row.pending_reminders_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReminder(row: CaseReminderRow): CaseReminder {
  return {
    id: row.id,
    caseId: row.case_id,
    caseTitle: row.case_title,
    clientName: row.client_name ?? null,
    title: row.title,
    dueAt: row.due_at,
    kind: row.kind,
    notes: row.notes,
    completed: row.completed === 1,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class CaseService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly clientService: ClientService,
    private readonly settingsService: SettingsService,
    private readonly aiEngine: AIEngine,
    private readonly conversationService: ConversationService,
    private readonly orchestrator: OrchestratorService,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  listCases(filters?: {
    search?: string;
    status?: LegalCaseStatus;
    clientId?: string;
    limit?: number;
    offset?: number;
  }): LegalCase[] {
    const clauses: string[] = [];
    const params: Array<string | number | null> = [];

    if (filters?.status) {
      clauses.push("lc.status = ?");
      params.push(filters.status);
    }
    if (filters?.clientId) {
      clauses.push("lc.client_id = ?");
      params.push(filters.clientId);
    }
    if (filters?.search?.trim()) {
      const pattern = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push(
        `(lower(lc.title) LIKE ? OR lower(coalesce(lc.cnj_number, '')) LIKE ? OR lower(coalesce(lc.court, '')) LIKE ? OR lower(coalesce(c.name, '')) LIKE ?)`,
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(1000, Math.max(1, filters?.limit ?? 500));
    const offset = Math.max(0, filters?.offset ?? 0);
    return this.db
      .all<LegalCaseRow>(
        `SELECT lc.*, c.name AS client_name,
          (SELECT count(*) FROM case_reminders r WHERE r.case_id = lc.id AND r.completed = 0) AS pending_reminders_count
         FROM legal_cases lc
         LEFT JOIN clients c ON c.id = lc.client_id
         ${where}
         ORDER BY lc.updated_at DESC
         LIMIT ? OFFSET ?`,
        ...params,
        limit,
        offset,
      )
      .map(mapCase);
  }

  getCaseById(id: string): LegalCase | null {
    const row = this.db.get<LegalCaseRow>(
      `SELECT lc.*, c.name AS client_name,
        (SELECT count(*) FROM case_reminders r WHERE r.case_id = lc.id AND r.completed = 0) AS pending_reminders_count
       FROM legal_cases lc
       LEFT JOIN clients c ON c.id = lc.client_id
       WHERE lc.id = ?`,
      id,
    );
    return row ? mapCase(row) : null;
  }

  createCase(input: CreateLegalCase): LegalCase {
    const id = nanoid();
    const now = new Date().toISOString();
    const cnjNumber = normalizeCnjNumber(input.cnjNumber);
    const resolved = resolveCourtFromCnj(cnjNumber);
    const court = input.court?.trim() || resolved?.court || null;
    const datajudAlias = resolved?.datajudAlias ?? null;
    const clientId = input.clientId?.trim() || null;

    if (clientId && !this.clientService.getById(clientId)) {
      throw new Error("Referenced client not found");
    }

    this.db.run(
      `INSERT INTO legal_cases
       (id, client_id, title, cnj_number, court, datajud_alias, area, status, opposing_party, notes, last_movement_text, last_movement_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      clientId,
      input.title.trim(),
      cnjNumber,
      court,
      datajudAlias,
      input.area?.trim() || null,
      input.status ?? "active",
      input.opposingParty?.trim() || null,
      input.notes?.trim() || null,
      input.lastMovementText?.trim() || null,
      input.lastMovementAt?.trim() || null,
      now,
      now,
    );

    const created = this.getCaseById(id);
    if (!created) throw new Error("Failed to read created case");
    return created;
  }

  updateCase(id: string, input: UpdateLegalCase): LegalCase | null {
    const existing = this.getCaseById(id);
    if (!existing) return null;

    const cnjNumber =
      input.cnjNumber !== undefined ? normalizeCnjNumber(input.cnjNumber) : existing.cnjNumber;
    const resolved = resolveCourtFromCnj(cnjNumber);
    const court =
      input.court !== undefined
        ? input.court?.trim() || resolved?.court || null
        : existing.court || resolved?.court || null;
    const datajudAlias = resolved?.datajudAlias ?? existing.datajudAlias;
    const clientId =
      input.clientId !== undefined ? input.clientId?.trim() || null : existing.clientId;

    if (clientId && !this.clientService.getById(clientId)) {
      throw new Error("Referenced client not found");
    }

    this.db.run(
      `UPDATE legal_cases
       SET client_id = ?, title = ?, cnj_number = ?, court = ?, datajud_alias = ?,
           area = ?, status = ?, opposing_party = ?, notes = ?,
           last_movement_text = ?, last_movement_at = ?, updated_at = ?
       WHERE id = ?`,
      clientId,
      input.title !== undefined ? input.title.trim() : existing.title,
      cnjNumber,
      court,
      datajudAlias,
      input.area !== undefined ? input.area?.trim() || null : existing.area,
      input.status ?? existing.status,
      input.opposingParty !== undefined
        ? input.opposingParty?.trim() || null
        : existing.opposingParty,
      input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
      input.lastMovementText !== undefined
        ? input.lastMovementText?.trim() || null
        : existing.lastMovementText,
      input.lastMovementAt !== undefined
        ? input.lastMovementAt?.trim() || null
        : existing.lastMovementAt,
      new Date().toISOString(),
      id,
    );

    return this.getCaseById(id);
  }

  deleteCase(id: string): boolean {
    return this.db.run("DELETE FROM legal_cases WHERE id = ?", id).changes > 0;
  }

  // --- Reminders & Deadlines ---

  listReminders(caseId: string): CaseReminder[] {
    return this.db
      .all<CaseReminderRow>(
        `SELECT r.*, lc.title AS case_title, c.name AS client_name
         FROM case_reminders r
         JOIN legal_cases lc ON lc.id = r.case_id
         LEFT JOIN clients c ON c.id = lc.client_id
         WHERE r.case_id = ?
         ORDER BY r.completed ASC, r.due_at ASC`,
        caseId,
      )
      .map(mapReminder);
  }

  listUpcomingReminders(daysAhead = 14): CaseReminder[] {
    const horizonDate = new Date(Date.now() + daysAhead * 86_400_000);
    const y = horizonDate.getFullYear();
    const m = String(horizonDate.getMonth() + 1).padStart(2, "0");
    const d = String(horizonDate.getDate()).padStart(2, "0");
    const horizonDateKey = `${y}-${m}-${d}`;
    return this.db
      .all<CaseReminderRow>(
        `SELECT r.*, lc.title AS case_title, c.name AS client_name
         FROM case_reminders r
         JOIN legal_cases lc ON lc.id = r.case_id
         LEFT JOIN clients c ON c.id = lc.client_id
         WHERE r.completed = 0 AND substr(r.due_at, 1, 10) <= ?
         ORDER BY substr(r.due_at, 1, 10) ASC, r.due_at ASC
         LIMIT 50`,
        horizonDateKey,
      )
      .map(mapReminder);
  }

  createReminder(caseId: string, input: CreateCaseReminder): CaseReminder {
    if (!this.getCaseById(caseId)) {
      throw new Error("Case not found");
    }
    const id = nanoid();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO case_reminders (id, case_id, title, due_at, kind, notes, completed, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      id,
      caseId,
      input.title.trim(),
      input.dueAt.trim(),
      input.kind ?? "deadline",
      input.notes?.trim() || null,
      now,
      now,
    );

    const row = this.db.get<CaseReminderRow>(
      `SELECT r.*, lc.title AS case_title, c.name AS client_name
       FROM case_reminders r
       JOIN legal_cases lc ON lc.id = r.case_id
       LEFT JOIN clients c ON c.id = lc.client_id
       WHERE r.id = ?`,
      id,
    );
    if (!row) throw new Error("Failed to read created reminder");
    return mapReminder(row);
  }

  updateReminder(id: string, input: UpdateCaseReminder): CaseReminder | null {
    const existing = this.db.get<CaseReminderRow>("SELECT * FROM case_reminders WHERE id = ?", id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextCompleted =
      input.completed !== undefined ? (input.completed ? 1 : 0) : existing.completed;
    const completedAt =
      input.completed === true ? now : input.completed === false ? null : existing.completed_at;

    this.db.run(
      `UPDATE case_reminders
       SET title = ?, due_at = ?, kind = ?, notes = ?, completed = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
      input.title !== undefined ? input.title.trim() : existing.title,
      input.dueAt !== undefined ? input.dueAt.trim() : existing.due_at,
      input.kind ?? existing.kind,
      input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
      nextCompleted,
      completedAt,
      now,
      id,
    );

    const row = this.db.get<CaseReminderRow>(
      `SELECT r.*, lc.title AS case_title, c.name AS client_name
       FROM case_reminders r
       JOIN legal_cases lc ON lc.id = r.case_id
       LEFT JOIN clients c ON c.id = lc.client_id
       WHERE r.id = ?`,
      id,
    );
    return row ? mapReminder(row) : null;
  }

  deleteReminder(id: string): boolean {
    return this.db.run("DELETE FROM case_reminders WHERE id = ?", id).changes > 0;
  }

  // --- DataJud (CNJ Public API) Sync ---

  async syncWithDatajud(caseId: string): Promise<DatajudSyncResult> {
    const legalCase = this.getCaseById(caseId);
    if (!legalCase) {
      throw new Error("Case not found");
    }
    if (!legalCase.cnjNumber) {
      return {
        ok: false,
        court: legalCase.court,
        datajudAlias: legalCase.datajudAlias,
        lastMovementText: legalCase.lastMovementText,
        lastMovementAt: legalCase.lastMovementAt,
        totalMovementsFound: 0,
        message: "Cadastre um número CNJ de 20 dígitos para consultar o DataJud.",
      };
    }

    const resolved = resolveCourtFromCnj(legalCase.cnjNumber);
    const alias = legalCase.datajudAlias ?? resolved?.datajudAlias ?? null;
    const court = legalCase.court ?? resolved?.court ?? null;
    if (!alias) {
      return {
        ok: false,
        court,
        datajudAlias: null,
        lastMovementText: legalCase.lastMovementText,
        lastMovementAt: legalCase.lastMovementAt,
        totalMovementsFound: 0,
        message: "Tribunal não mapeado para o endpoint público do DataJud.",
      };
    }

    const rawApiKey = this.settingsService.getSecret(SECRET_NAMES.datajudApiKey);
    const apiKey = rawApiKey
      ?.trim()
      .replace(/^authorization:\s*/i, "")
      .replace(/^apikey\s+/i, "")
      .replace(/^["']|["']$/g, "")
      .trim();
    if (!apiKey) {
      return {
        ok: false,
        court,
        datajudAlias: alias,
        lastMovementText: legalCase.lastMovementText,
        lastMovementAt: legalCase.lastMovementAt,
        totalMovementsFound: 0,
        message:
          "Configure sua chave pública gratuita do DataJud (CNJ) em Configurações → Segurança e Backup para sincronizar movimentações.",
      };
    }

    const digits = legalCase.cnjNumber.replace(/\D+/g, "");
    const url = `https://api-publica.datajud.cnj.jus.br/${alias}/_search`;

    try {
      const response = await this.fetchFn(url, {
        method: "POST",
        headers: {
          Authorization: `APIKey ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          size: 10,
          query: { match: { numeroProcesso: digits } },
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        const rawBody =
          typeof response.text === "function" ? await response.text().catch(() => "") : "";
        const snippet = rawBody.replace(/\s+/g, " ").trim().slice(0, 180);
        let hint = "";
        if (response.status === 401 || response.status === 403) {
          hint =
            " — Chave rejeitada pelo CNJ. Confira se copiou a chave pública atual da Wiki do DataJud (sem espaços extras).";
        } else if (response.status === 404) {
          hint = ` — Índice "${alias}" não encontrado na API do DataJud.`;
        } else if (response.status === 429) {
          hint = " — Limite temporário de consultas atingido no CNJ. Aguarde alguns minutos.";
        } else if (response.status >= 500) {
          hint = " — Instabilidade temporária no servidor do DataJud/CNJ.";
        }
        return {
          ok: false,
          court,
          datajudAlias: alias,
          lastMovementText: legalCase.lastMovementText,
          lastMovementAt: legalCase.lastMovementAt,
          totalMovementsFound: 0,
          message: `DataJud retornou HTTP ${response.status} (${alias})${hint}${snippet ? ` [Detalhe: ${snippet}]` : ""}`,
        };
      }

      const data = (await response.json()) as {
        hits?: {
          hits?: Array<{
            _source?: {
              movimentos?: Array<{ nome?: string; dataHora?: string }>;
            };
          }>;
        };
      };

      // P1 #8: Merge movements across ALL returned instances/degrees so appellate updates aren't missed
      const movimentos = (data.hits?.hits ?? []).flatMap((hit) => hit._source?.movimentos ?? []);
      if (movimentos.length === 0) {
        return {
          ok: true,
          court,
          datajudAlias: alias,
          lastMovementText: legalCase.lastMovementText,
          lastMovementAt: legalCase.lastMovementAt,
          totalMovementsFound: 0,
          message: "Processo não encontrado ou sem movimentações públicas no DataJud.",
        };
      }

      const sorted = [...movimentos].sort((a, b) =>
        (b.dataHora ?? "").localeCompare(a.dataHora ?? ""),
      );
      const latest = sorted[0];
      const latestText = latest?.nome?.trim() || "Movimentação registrada";
      const latestAt = latest?.dataHora ?? new Date().toISOString();

      // Do not regress lastMovement if the case already holds a newer movement timestamp
      const existingAt = legalCase.lastMovementAt ?? "";
      const isNewerOrMissing = !existingAt || latestAt.localeCompare(existingAt) >= 0;

      if (isNewerOrMissing) {
        this.updateCase(caseId, {
          court: court ?? undefined,
          lastMovementText: latestText,
          lastMovementAt: latestAt,
        });
      }

      return {
        ok: true,
        court,
        datajudAlias: alias,
        lastMovementText: isNewerOrMissing ? latestText : legalCase.lastMovementText,
        lastMovementAt: isNewerOrMissing ? latestAt : legalCase.lastMovementAt,
        totalMovementsFound: movimentos.length,
        message: isNewerOrMissing
          ? "Última movimentação atualizada via DataJud (CNJ)."
          : "Consulta DataJud concluída (o caso já possui movimentação mais recente).",
      };
    } catch (error) {
      const errObj = error as {
        message?: string;
        name?: string;
        cause?: { code?: string; message?: string };
      };
      const causeDetail = errObj?.cause?.code || errObj?.cause?.message || "";
      const baseMsg =
        errObj?.name === "TimeoutError"
          ? "Tempo esgotado (15s) ao consultar o servidor do DataJud/CNJ."
          : errObj?.message || String(error);
      const fullMessage = causeDetail
        ? `Falha ao conectar no DataJud (${alias}): ${baseMsg} (${causeDetail})`
        : `Falha ao conectar no DataJud (${alias}): ${baseMsg}`;
      return {
        ok: false,
        court,
        datajudAlias: alias,
        lastMovementText: legalCase.lastMovementText,
        lastMovementAt: legalCase.lastMovementAt,
        totalMovementsFound: 0,
        message: fullMessage,
      };
    }
  }

  // --- Legal-to-Plain-Language Translator ("Tradutor de Juridiquês") ---

  async translateMovement(
    caseId: string,
    input: TranslateMovementRequest,
  ): Promise<TranslateMovementResponse> {
    const legalCase = this.getCaseById(caseId);
    if (!legalCase) {
      throw new Error("Case not found");
    }

    const originalText = (input.movementText ?? legalCase.lastMovementText ?? "").trim();
    if (!originalText) {
      throw new Error("Movement text is required");
    }

    const client = legalCase.clientId ? this.clientService.getById(legalCase.clientId) : null;
    const greetingName = client?.name?.split(" ")[0] ?? "Cliente";

    const system = [
      "Você é um assistente jurídico brasileiro especializado em traduzir andamentos processuais ('juridiquês') para linguagem clara, humana e acolhedora para clientes leigos.",
      "Regras obrigatórias:",
      "- Escreva uma mensagem pronta para WhatsApp ou E-mail (entre 3 e 6 linhas, tom respeitoso, claro e informativo).",
      "- Explique de forma prática o que aconteceu nesta movimentação e qual costuma ser o próximo passo normal do processo, sem termos técnicos complicados.",
      "- NUNCA prometa vitória, prazos exatos do juiz ou resultados garantidos.",
      "- NUNCA repita marcadores técnicos como [CPF], [CNPJ], [PROCESSO_CNJ], [TELEFONE] ou [EMAIL] na resposta.",
      "- Comece cumprimentando o cliente pelo primeiro nome e finalize dizendo que o escritório segue acompanhando e avisará sobre novidades.",
    ].join("\n");

    const userPrompt = [
      `Cliente: ${greetingName}`,
      `Caso: ${legalCase.title}`,
      `Andamento técnico: ${originalText}`,
    ].join("\n");

    let translatedText: string;
    let usedFallback = false;

    try {
      const aiText = await this.aiEngine.generatePlainText(system, userPrompt, {
        source: "translator",
        checkPiiLeak: true,
      });
      if (!aiText.trim()) {
        throw new Error("Empty translation");
      }
      translatedText = aiText.trim();
    } catch {
      usedFallback = true;
      // LGPD: Never dump raw captured court text (up to 4,000 chars) into a client draft when AI fails
      translatedText = `Olá, ${greetingName}! Registramos uma nova atualização no seu processo "${legalCase.title}". Nossa equipe jurídica já está analisando os detalhes e entrará em contato assim que houver novidades.`;
    }

    let draftId: string | null = null;
    const draftIds: string[] = [];
    let resolvedChannel: ChannelType | null = null;

    if (input.createCopilotDraft) {
      if (!client) {
        throw new Error("Link a client to this case before creating a Copilot draft");
      }

      const targetChannels: ChannelType[] = [];
      if (input.channel === "both") {
        if (!client.whatsapp && !client.email) {
          throw new Error("Client has neither WhatsApp nor E-mail registered");
        }
        if (!client.whatsapp) {
          throw new Error("Client does not have a WhatsApp number registered");
        }
        if (!client.email) {
          throw new Error("Client does not have an E-mail address registered");
        }
        targetChannels.push("whatsapp", "email");
      } else {
        let singleChannel: ChannelType | null = input.channel ?? null;
        if (!singleChannel) {
          singleChannel = client.whatsapp ? "whatsapp" : client.email ? "email" : null;
        }
        if (!singleChannel) {
          throw new Error("Client has neither WhatsApp nor E-mail registered");
        }
        if (singleChannel === "whatsapp" && !client.whatsapp) {
          throw new Error("Client does not have a WhatsApp number registered");
        }
        if (singleChannel === "email" && !client.email) {
          throw new Error("Client does not have an E-mail address registered");
        }
        targetChannels.push(singleChannel);
      }

      for (const ch of targetChannels) {
        const externalId =
          ch === "whatsapp" ? toWhatsappJid(client.whatsapp!) : client.email!.toLowerCase();
        const contactAddress = ch === "whatsapp" ? toWhatsappJid(client.whatsapp!) : client.email!;

        const conv = this.conversationService.upsertConversation({
          channel: ch,
          externalId,
          clientId: client.id,
          contactName: client.name,
          contactAddress,
          lastSubject: ch === "email" ? `Atualização: ${legalCase.title}` : null,
        });

        const draft = this.orchestrator.createProactiveDraft({
          conversationId: conv.id,
          channel: ch,
          subject: ch === "email" ? `Atualização do processo: ${legalCase.title}` : null,
          suggestedReply: translatedText,
          reason: `Tradutor de Juridiquês — ${legalCase.title}`,
          confidence: usedFallback ? 0.65 : 0.92,
        });

        draftIds.push(draft.id);
      }

      draftId = draftIds[0] ?? null;
      resolvedChannel = targetChannels[0] ?? null;
    }

    return {
      originalText,
      translatedText,
      draftId,
      draftIds,
      channel: resolvedChannel,
      usedFallback,
    };
  }
}
