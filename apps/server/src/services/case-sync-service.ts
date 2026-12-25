import type {
  BrowserClipRequest,
  BrowserClipResponse,
  DatajudBatchSyncResult,
} from "@newrome/shared";
import { normalizeCnjNumber, type CaseService } from "./case-service.js";
import type { SettingsService } from "./settings-service.js";

const CNJ_REGEX = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/;

/**
 * Formats a civil date `YYYY-MM-DD` in the office's configured IANA timezone so late-night
 * browser clips in Brazil (UTC-3) never roll over to the next UTC day.
 */
export function formatOfficeCivilDate(date: Date, timeZone = "America/Sao_Paulo"): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
}

export function extractCnjFromText(text: string): string | null {
  const match = CNJ_REGEX.exec(text);
  if (!match?.[0]) return null;
  try {
    return normalizeCnjNumber(match[0]);
  } catch {
    return null;
  }
}

export class CaseSyncService {
  constructor(
    private readonly caseService: CaseService,
    private readonly settingsService?: SettingsService,
  ) {}

  async syncAllActiveWithDatajud(maxCases = 25): Promise<DatajudBatchSyncResult> {
    const activeCases = this.caseService
      .listCases({ status: "active", limit: 200 })
      .filter((c) => Boolean(c.cnjNumber && c.datajudAlias))
      .slice(0, Math.min(50, Math.max(1, maxCases)));

    let synced = 0;
    let updated = 0;
    let failed = 0;
    const errors: DatajudBatchSyncResult["errors"] = [];

    for (const legalCase of activeCases) {
      const prevMovement = legalCase.lastMovementText;
      const res = await this.caseService.syncWithDatajud(legalCase.id);
      if (res.ok) {
        synced += 1;
        if (res.lastMovementText && res.lastMovementText !== prevMovement) {
          updated += 1;
        }
      } else {
        failed += 1;
        errors.push({
          caseId: legalCase.id,
          title: legalCase.title,
          message: res.message,
        });
      }
    }

    return {
      totalEligible: activeCases.length,
      synced,
      updated,
      failed,
      errors,
    };
  }

  /**
   * Receives a 1-click clip sent by the browser extension while the lawyer is viewing
   * PJe / e-SAJ / eproc locally (no digital certificate is ever touched by NewRome).
   */
  async ingestBrowserClip(input: BrowserClipRequest): Promise<BrowserClipResponse> {
    const detectedCnj = input.cnjNumber
      ? normalizeCnjNumber(input.cnjNumber)
      : extractCnjFromText(input.movementText);

    const existingCases = detectedCnj
      ? this.caseService.listCases({ search: detectedCnj, limit: 10 })
      : [];
    let targetCase = existingCases.find((c) => c.cnjNumber === detectedCnj) ?? null;
    let caseCreated = false;

    const timeZone =
      this.settingsService?.getSettings().operation.businessHours.timezone ?? "America/Sao_Paulo";
    const todayKey = formatOfficeCivilDate(new Date(), timeZone);

    if (!targetCase) {
      if (input.createCaseIfMissing === false) {
        throw new Error("No matching case found for clipped CNJ number");
      }
      targetCase = this.caseService.createCase({
        title:
          input.title?.trim() || (detectedCnj ? `Processo ${detectedCnj}` : "Andamento capturado"),
        cnjNumber: detectedCnj,
        notes: input.sourceUrl ? `Capturado de: ${input.sourceUrl}` : null,
        lastMovementText: input.movementText.trim().slice(0, 4000),
        lastMovementAt: todayKey,
      });
      caseCreated = true;
    } else {
      targetCase =
        this.caseService.updateCase(targetCase.id, {
          lastMovementText: input.movementText.trim().slice(0, 4000),
          lastMovementAt: todayKey,
        }) ?? targetCase;
    }

    let translatedText: string | null = null;
    let draftId: string | null = null;

    if (input.createCopilotDraft) {
      const translated = await this.caseService.translateMovement(targetCase.id, {
        movementText: input.movementText.trim().slice(0, 4000),
        createCopilotDraft: Boolean(targetCase.clientId),
        channel: input.channel,
      });
      translatedText = translated.translatedText;
      draftId = translated.draftId;
    }

    return {
      caseId: targetCase.id,
      caseCreated,
      translatedText,
      draftId,
    };
  }
}
