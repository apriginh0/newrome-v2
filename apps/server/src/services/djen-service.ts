import crypto from "node:crypto";
import { nanoid } from "nanoid";
import type {
  ChannelType,
  DjenPublication,
  DjenPublicationStatus,
  DjenSyncRequest,
  DjenSyncResult,
} from "@newrome/shared";
import type { AIEngine } from "../ai/ai-engine.js";
import type { DatabaseDriver } from "../db/driver.js";
import { normalizeCnjNumber, type CaseService } from "./case-service.js";
import type { SettingsService } from "./settings-service.js";

interface DjenRow {
  id: string;
  external_id: string;
  cnj_number: string | null;
  case_id: string | null;
  case_title?: string | null;
  court: string | null;
  publication_date: string;
  summary: string;
  raw_text: string;
  oab_number: string;
  oab_state: string;
  status: DjenPublicationStatus;
  created_at: string;
}

function mapPublication(row: DjenRow): DjenPublication {
  return {
    id: row.id,
    externalId: row.external_id,
    cnjNumber: row.cnj_number,
    caseId: row.case_id,
    caseTitle: row.case_title ?? null,
    court: row.court,
    publicationDate: row.publication_date,
    summary: row.summary,
    rawText: row.raw_text,
    oabNumber: row.oab_number,
    oabState: row.oab_state,
    status: row.status,
    createdAt: row.created_at,
  };
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

interface ComunicaApiItem {
  id?: string | number;
  numero_processo?: string;
  numeroprocessocommascara?: string;
  siglaTribunal?: string;
  data_disponibilizacao?: string;
  tipoComunicacao?: string;
  texto?: string;
}

export class DjenService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly settingsService: SettingsService,
    private readonly caseService: CaseService,
    private readonly aiEngine: AIEngine,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  listPublications(options?: {
    status?: DjenPublicationStatus;
    limit?: number;
    offset?: number;
  }): DjenPublication[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (options?.status) {
      clauses.push("p.status = ?");
      params.push(options.status);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(200, Math.max(1, options?.limit ?? 50));
    const offset = Math.max(0, options?.offset ?? 0);

    return this.db
      .all<DjenRow>(
        `SELECT p.*, lc.title AS case_title
         FROM djen_publications p
         LEFT JOIN legal_cases lc ON lc.id = p.case_id
         ${where}
         ORDER BY p.publication_date DESC, p.created_at DESC
         LIMIT ? OFFSET ?`,
        ...params,
        limit,
        offset,
      )
      .map(mapPublication);
  }

  getById(id: string): DjenPublication | null {
    const row = this.db.get<DjenRow>(
      `SELECT p.*, lc.title AS case_title
       FROM djen_publications p
       LEFT JOIN legal_cases lc ON lc.id = p.case_id
       WHERE p.id = ?`,
      id,
    );
    return row ? mapPublication(row) : null;
  }

  updateStatus(id: string, status: DjenPublicationStatus): DjenPublication | null {
    const res = this.db.run("UPDATE djen_publications SET status = ? WHERE id = ?", status, id);
    if (res.changes === 0) return null;
    return this.getById(id);
  }

  async syncByOab(req?: DjenSyncRequest): Promise<DjenSyncResult> {
    const general = this.settingsService.getSettings().general;
    const rawOab = (req?.oabNumber ?? general.oabNumber ?? "").replace(/\D+/g, "");
    const rawUf = (req?.oabState ?? general.oabState ?? "").trim().toUpperCase();

    if (!rawOab || rawUf.length !== 2) {
      return {
        ok: false,
        fetched: 0,
        inserted: 0,
        linkedToCases: 0,
        message:
          "Informe o número da OAB e a UF (2 letras) em Configurações → Segurança e Backup para consultar o DJEN.",
      };
    }

    const daysBack = req?.daysBack ?? 7;
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - daysBack * 86_400_000);
    const params = new URLSearchParams({
      numeroOab: rawOab,
      ufOab: rawUf,
      dataDisponibilizacaoInicio: formatDateKey(startDate),
      dataDisponibilizacaoFim: formatDateKey(endDate),
      itensPorPagina: "50",
    });

    const url = `https://comunicaapi.pje.jus.br/api/v1/comunicacao?${params.toString()}`;

    try {
      const response = await this.fetchFn(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        return {
          ok: false,
          fetched: 0,
          inserted: 0,
          linkedToCases: 0,
          message: `API do DJEN/Comunica PJe retornou HTTP ${response.status}.`,
        };
      }

      const payload = (await response.json()) as { items?: ComunicaApiItem[] };
      const items = Array.isArray(payload.items) ? payload.items : [];
      let inserted = 0;
      let linkedToCases = 0;
      const now = new Date().toISOString();

      for (const item of items) {
        const rawText = (item.texto ?? "").trim();
        if (!rawText) continue;

        const contentHash = crypto
          .createHash("sha256")
          .update(`${rawOab}|${rawUf}|${item.data_disponibilizacao ?? ""}|${rawText}`)
          .digest("hex")
          .slice(0, 24);
        const externalId = String(item.id ?? `sha256-${contentHash}`);

        let normalizedCnj: string | null = null;
        const cnjCandidate = item.numeroprocessocommascara ?? item.numero_processo;
        if (cnjCandidate) {
          try {
            normalizedCnj = normalizeCnjNumber(cnjCandidate);
          } catch {
            normalizedCnj = null;
          }
        }

        const matchedCase = normalizedCnj
          ? this.db.get<{ id: string }>(
              "SELECT id FROM legal_cases WHERE cnj_number = ? LIMIT 1",
              normalizedCnj,
            )
          : undefined;
        const caseId = matchedCase?.id ?? null;

        const pubDate = (item.data_disponibilizacao ?? formatDateKey(endDate)).slice(0, 10);
        const summaryPrefix = item.tipoComunicacao ? `[${item.tipoComunicacao}] ` : "";
        const summary = `${summaryPrefix}${rawText.replace(/\s+/g, " ").slice(0, 220)}`;

        const result = this.db.run(
          `INSERT OR IGNORE INTO djen_publications
           (id, external_id, cnj_number, case_id, court, publication_date, summary, raw_text, oab_number, oab_state, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
          nanoid(),
          externalId,
          normalizedCnj,
          caseId,
          item.siglaTribunal ?? null,
          pubDate,
          summary,
          rawText,
          rawOab,
          rawUf,
          now,
        );

        if (result.changes > 0) {
          inserted += 1;
          if (caseId) {
            linkedToCases += 1;
            this.caseService.updateCase(caseId, {
              lastMovementText: summary,
              lastMovementAt: pubDate,
            });
          }
        }
      }

      return {
        ok: true,
        fetched: items.length,
        inserted,
        linkedToCases,
        message:
          inserted > 0
            ? `${inserted} nova(s) publicação(ões) importada(s) do DJEN (${linkedToCases} vinculada(s) a casos).`
            : `Consulta DJEN concluída (${items.length} verificada(s), nenhuma publicação nova).`,
      };
    } catch (error) {
      return {
        ok: false,
        fetched: 0,
        inserted: 0,
        linkedToCases: 0,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async translatePublication(
    pubId: string,
    options?: { createCopilotDraft?: boolean; channel?: ChannelType },
  ): Promise<{ translatedText: string; draftId: string | null }> {
    const pub = this.getById(pubId);
    if (!pub) {
      throw new Error("Publication not found");
    }

    if (pub.caseId) {
      const res = await this.caseService.translateMovement(pub.caseId, {
        movementText: pub.rawText.slice(0, 3500),
        createCopilotDraft: options?.createCopilotDraft,
        channel: options?.channel,
      });
      this.updateStatus(pub.id, res.draftId ? "drafted" : "reviewed");
      return { translatedText: res.translatedText, draftId: res.draftId };
    }

    const system = [
      "Você é um assistente jurídico brasileiro que resume publicações do Diário de Justiça em linguagem simples e clara para o advogado e seu cliente (máximo 5 linhas, sem prometer resultados).",
    ].join("\n");

    let translatedText: string;
    try {
      const aiText = await this.aiEngine.generatePlainText(
        system,
        `Publicação (${pub.court ?? "DJEN"} - ${pub.publicationDate}):\n${pub.rawText.slice(0, 3500)}`,
        { source: "djen", checkPiiLeak: true },
      );
      translatedText = aiText.trim() || pub.summary;
    } catch {
      translatedText = `Publicação registrada em ${pub.publicationDate} (${pub.court ?? "DJEN"}): ${pub.summary}`;
    }

    this.updateStatus(pub.id, "reviewed");
    return { translatedText, draftId: null };
  }

  /**
   * Lightweight periodic check: syncs DJEN only if OAB+UF are configured and at least
   * `intervalHours` have elapsed since the last automatic sync (persisted in `configs`).
   */
  async syncIfDue(intervalHours = 12, now = new Date()): Promise<DjenSyncResult | null> {
    const general = this.settingsService.getSettings().general;
    const rawOab = (general.oabNumber ?? "").replace(/\D+/g, "");
    const rawUf = (general.oabState ?? "").trim().toUpperCase();
    if (!rawOab || rawUf.length !== 2) {
      return null;
    }

    const row = this.db.get<{ value_json: string }>(
      "SELECT value_json FROM configs WHERE key = 'djen_last_auto_sync'",
    );
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as { at?: string };
        if (parsed.at) {
          const elapsedMs = now.getTime() - new Date(parsed.at).getTime();
          if (Number.isFinite(elapsedMs) && elapsedMs < intervalHours * 3_600_000) {
            return null;
          }
        }
      } catch {
        // ignore corrupted timestamp
      }
    }

    const result = await this.syncByOab({ daysBack: 3 });
    if (result.ok) {
      this.db.run(
        `INSERT INTO configs (key, value_json, updated_at) VALUES ('djen_last_auto_sync', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        JSON.stringify({ at: now.toISOString(), inserted: result.inserted }),
        now.toISOString(),
      );
    }
    return result;
  }
}
