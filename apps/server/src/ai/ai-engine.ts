import { generateText } from "ai";
import type { AIAuditLog, AIAuditSummary, AIDecision, AIProviderType } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import type { GuidelineService } from "../services/guideline-service.js";
import { SECRET_NAMES, type SettingsService } from "../services/settings-service.js";
import { insertAuditLog, queryAuditLogs, queryAuditSummary } from "./ai-audit-repo.js";
import {
  buildSystemPrompt,
  defaultGenerateDecision,
  getStartOfOfficeDayIso,
  isAiFeaturesEnabled,
  MAX_HISTORY_TURNS,
  sanitizeTurnContent,
  wrapUntrustedUserMessage,
  type AIEvaluateInput,
  type AIEvaluateResult,
  type ConversationTurn,
  type GenerateDecisionFn,
} from "./ai-prompts.js";
import { runCliDecision, runCliPlainText, type CliCommandRunner } from "./cli-provider.js";
import { estimateCostUsd } from "./cost-estimator.js";
import { maskPii } from "./pii-masker.js";
import { isStrictLoopbackAiUrl, runOllamaDecision, runOllamaPlainText } from "./ollama-provider.js";
import { validateReply } from "./post-validator.js";
import { defaultModelFactory, type ModelFactory, type ProviderConfig } from "./provider-factory.js";

export {
  buildSystemPrompt,
  getStartOfOfficeDayIso,
  isAiFeaturesEnabled,
  PROMPT_VERSION,
  type AIEvaluateInput,
  type AIEvaluateResult,
  type ConversationTurn,
  type GenerateDecisionFn,
} from "./ai-prompts.js";

export class AIEngine {
  private readonly modelFactory: ModelFactory;
  private readonly generateDecision: GenerateDecisionFn;
  private readonly hasCustomDecisionFn: boolean;
  private readonly cliRunner?: CliCommandRunner;
  private readonly fetchFn?: typeof fetch;
  private inFlightReservedUsd = 0;

  constructor(
    private readonly db: DatabaseDriver,
    private readonly settingsService: SettingsService,
    private readonly guidelineService: GuidelineService,
    options?: {
      modelFactory?: ModelFactory;
      generateDecision?: GenerateDecisionFn;
      cliRunner?: CliCommandRunner;
      fetchFn?: typeof fetch;
    },
  ) {
    this.modelFactory = options?.modelFactory ?? defaultModelFactory;
    this.generateDecision = options?.generateDecision ?? defaultGenerateDecision;
    this.hasCustomDecisionFn = Boolean(options?.generateDecision);
    this.cliRunner = options?.cliRunner;
    this.fetchFn = options?.fetchFn;
  }

  getTodaySpentUsd(now = new Date()): number {
    const timeZone =
      this.settingsService.getSettings().operation.businessHours.timezone || "America/Sao_Paulo";
    const startOfDayIso = getStartOfOfficeDayIso(timeZone, now);
    const row = this.db.get<{ total: number }>(
      "SELECT coalesce(sum(estimated_cost_usd), 0) AS total FROM ai_audit_logs WHERE created_at >= ?",
      startOfDayIso,
    );
    return Number((row?.total ?? 0).toFixed(6));
  }

  /**
   * Reserves an estimated in-flight spend slice synchronously before awaiting the provider
   * so concurrent calls near the daily limit cannot slip past `dailyCostLimitUsd`.
   */
  private reserveAiBudget(
    provider: AIProviderType,
    model: string,
    dailyLimitUsd: number,
    estimatedInputChars: number,
    maxOutputTokens: number,
  ): { error: string | null; reservedUsd: number } {
    if (!isAiFeaturesEnabled()) {
      return {
        error: "AI features are disabled by AI_FEATURES_ENABLED kill-switch",
        reservedUsd: 0,
      };
    }
    if (provider !== "ollama" && provider !== "cli" && dailyLimitUsd > 0) {
      const spent = this.getTodaySpentUsd();
      const projected = spent + this.inFlightReservedUsd;
      if (projected >= dailyLimitUsd) {
        return {
          error: `Daily AI spend limit ($${dailyLimitUsd.toFixed(2)}) reached ($${projected.toFixed(4)} spent/reserved today)`,
          reservedUsd: 0,
        };
      }
      const estInputTokens = Math.max(200, Math.ceil(estimatedInputChars / 4));
      const estCallCost = estimateCostUsd(provider, model, estInputTokens, maxOutputTokens);
      if (projected + estCallCost > dailyLimitUsd && projected > 0) {
        return {
          error: `Daily AI spend limit ($${dailyLimitUsd.toFixed(2)}) would be exceeded by this call ($${projected.toFixed(4)} + ~$${estCallCost.toFixed(4)})`,
          reservedUsd: 0,
        };
      }
      this.inFlightReservedUsd = Number((this.inFlightReservedUsd + estCallCost).toFixed(8));
      return { error: null, reservedUsd: estCallCost };
    }
    return { error: null, reservedUsd: 0 };
  }

  private releaseAiBudget(reservedUsd: number): void {
    if (reservedUsd > 0) {
      this.inFlightReservedUsd = Math.max(
        0,
        Number((this.inFlightReservedUsd - reservedUsd).toFixed(8)),
      );
    }
  }

  async evaluate(input: AIEvaluateInput): Promise<AIEvaluateResult> {
    const settings = this.settingsService.getSettings();
    const mode = input.modeOverride ?? settings.operation.mode;
    const apiKey = this.settingsService.getSecret(SECRET_NAMES.aiApiKey);
    const isLocalOllama =
      settings.ai.provider === "ollama" && isStrictLoopbackAiUrl(settings.ai.baseUrl);
    const shouldMask = settings.ai.piiMaskingEnabled && !isLocalOllama;
    const maxOutputTokens = settings.ai.maxOutputTokens ?? 1024;
    const dailyCostLimitUsd = settings.ai.dailyCostLimitUsd ?? 5;

    const { error: guardError, reservedUsd } = this.reserveAiBudget(
      settings.ai.provider,
      settings.ai.model,
      dailyCostLimitUsd,
      input.incomingMessage.length +
        (input.history ?? []).reduce((sum, turn) => sum + turn.content.length, 0),
      maxOutputTokens,
    );
    if (guardError) {
      const fallbackDecision: AIDecision = {
        action: "escalate",
        confidence: 0,
        matchedGuidelineIds: [],
        replyText: null,
        reason: guardError,
      };
      const auditLog =
        input.persistAudit === false
          ? null
          : this.recordAudit({
              conversationId: input.conversationId,
              channel: input.channel,
              mode,
              provider: settings.ai.provider,
              model: settings.ai.model,
              action: "escalate",
              confidence: 0,
              reason: guardError,
              inputTokens: 0,
              outputTokens: 0,
              estimatedCostUsd: 0,
              guardrailBlocked: false,
              guardrailReason: null,
              piiMasked: false,
              simulatedReply: null,
            });
      return {
        ok: false,
        decision: fallbackDecision,
        auditLog,
        guardrailBlocked: false,
        guardrailViolations: [],
        piiMasked: false,
        errorMessage: guardError,
      };
    }

    let piiMasked = false;
    const boundedHistory = (input.history ?? []).slice(-MAX_HISTORY_TURNS);
    // P1 #1: Mask PII across ALL history turns (user AND assistant) before sending to cloud/CLI models
    const sanitizedHistory = boundedHistory.map((turn) => {
      const bounded = sanitizeTurnContent(turn.content);
      if (!shouldMask) {
        return {
          ...turn,
          content: turn.role === "user" ? wrapUntrustedUserMessage(bounded) : bounded,
        };
      }
      const res = maskPii(bounded);
      if (res.replacementsCount > 0) piiMasked = true;
      return {
        ...turn,
        content: turn.role === "user" ? wrapUntrustedUserMessage(res.maskedText) : res.maskedText,
      };
    });

    let sanitizedMessage = sanitizeTurnContent(input.incomingMessage);
    if (shouldMask) {
      const res = maskPii(sanitizedMessage);
      if (res.replacementsCount > 0) piiMasked = true;
      sanitizedMessage = res.maskedText;
    }

    const guidelines = this.guidelineService.searchRelevant(sanitizedMessage);
    const system = buildSystemPrompt(guidelines, input.extraSystemContext);
    const messages: ConversationTurn[] = [
      ...sanitizedHistory,
      { role: "user", content: wrapUntrustedUserMessage(sanitizedMessage) },
    ];

    try {
      const response =
        settings.ai.provider === "cli"
          ? await runCliDecision({
              cliTool: settings.ai.cliTool ?? "antigravity",
              model: settings.ai.model,
              system,
              messages,
              timeoutMs: settings.ai.timeoutMs,
              runner: this.cliRunner,
            })
          : settings.ai.provider === "ollama" && !this.hasCustomDecisionFn
            ? await runOllamaDecision({
                baseUrl: settings.ai.baseUrl,
                model: settings.ai.model,
                system,
                messages,
                timeoutMs: Math.max(settings.ai.timeoutMs, 60000),
                maxOutputTokens,
                fetchFn: this.fetchFn,
              })
            : await this.generateDecision({
                model: this.modelFactory({
                  provider: settings.ai.provider,
                  model: settings.ai.model,
                  apiKey,
                  baseUrl: settings.ai.baseUrl,
                }),
                system,
                messages,
                timeoutMs: settings.ai.timeoutMs,
                maxOutputTokens,
              });

      let decision: AIDecision = response.output;
      let guardrailBlocked = false;
      let guardrailViolations: string[] = [];

      if (decision.replyText && (decision.action === "reply" || decision.action === "draft")) {
        // Validate links/phones/emails against ALL active office guidelines (not only the FTS top-K)
        // to avoid false positives when referencing authorized contacts from earlier conversation turns.
        const allEnabledGuidelines = this.guidelineService.list({ enabledOnly: true });
        const validation = validateReply(
          decision.replyText,
          allEnabledGuidelines,
          settings.ai.maxReplyChars,
          input.extraSystemContext,
        );
        if (!validation.valid) {
          guardrailBlocked = true;
          guardrailViolations = validation.violations;
          decision = {
            ...decision,
            action: "escalate",
            replyText: null,
            reason: `${decision.reason} [Guardrail bloqueou: ${validation.violations.join(", ")}]`,
          };
        }
      }

      const estimatedCostUsd = estimateCostUsd(
        settings.ai.provider,
        settings.ai.model,
        response.inputTokens,
        response.outputTokens,
      );

      const auditLog =
        input.persistAudit === false
          ? null
          : this.recordAudit({
              conversationId: input.conversationId,
              channel: input.channel,
              mode,
              provider: settings.ai.provider,
              model: settings.ai.model,
              action: decision.action,
              confidence: decision.confidence,
              reason: decision.reason,
              inputTokens: response.inputTokens,
              outputTokens: response.outputTokens,
              estimatedCostUsd,
              guardrailBlocked,
              guardrailReason: guardrailBlocked ? guardrailViolations.join(", ") : null,
              piiMasked,
              simulatedReply:
                mode === "simulation" || input.channel === "test" ? decision.replyText : null,
            });

      return {
        ok: true,
        decision,
        auditLog,
        guardrailBlocked,
        guardrailViolations,
        piiMasked,
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const fallbackDecision: AIDecision = {
        action: "escalate",
        confidence: 0,
        matchedGuidelineIds: [],
        replyText: null,
        reason: `AI provider error: ${errMsg}`,
      };
      const auditLog =
        input.persistAudit === false
          ? null
          : this.recordAudit({
              conversationId: input.conversationId,
              channel: input.channel,
              mode,
              provider: settings.ai.provider,
              model: settings.ai.model,
              action: "escalate",
              confidence: 0,
              reason: fallbackDecision.reason,
              inputTokens: 0,
              outputTokens: 0,
              estimatedCostUsd: 0,
              guardrailBlocked: false,
              guardrailReason: null,
              piiMasked,
              simulatedReply: null,
            });

      return {
        ok: false,
        decision: fallbackDecision,
        auditLog,
        guardrailBlocked: false,
        guardrailViolations: [],
        piiMasked,
        errorMessage: errMsg,
      };
    } finally {
      this.releaseAiBudget(reservedUsd);
    }
  }

  async testConnection(override?: Partial<ProviderConfig>): Promise<{
    ok: boolean;
    message: string;
    model: string;
    provider: AIProviderType;
  }> {
    const settings = this.settingsService.getSettings();
    const provider = override?.provider ?? settings.ai.provider;
    const modelName = override?.model ?? settings.ai.model;
    const baseUrl = override?.baseUrl !== undefined ? override.baseUrl : settings.ai.baseUrl;
    const cliTool = override?.cliTool ?? settings.ai.cliTool ?? "antigravity";
    const apiKey =
      override?.apiKey !== undefined
        ? override.apiKey
        : this.settingsService.getSecret(SECRET_NAMES.aiApiKey);

    if (!isAiFeaturesEnabled()) {
      return {
        ok: false,
        message: "AI features are disabled by AI_FEATURES_ENABLED kill-switch",
        model: modelName,
        provider,
      };
    }

    try {
      const healthSystem =
        "Responda com action='ignore', confidence=1, reason='healthcheck', replyText=null.";
      const healthMessages: ConversationTurn[] = [{ role: "user", content: "ping" }];
      const timeoutMs =
        provider === "cli"
          ? Math.min(Math.max(settings.ai.timeoutMs, 30000), 60000)
          : provider === "ollama"
            ? Math.min(Math.max(settings.ai.timeoutMs, 60000), 90000)
            : Math.min(settings.ai.timeoutMs, 20000);

      if (provider === "cli") {
        await runCliDecision({
          cliTool,
          model: modelName,
          system: healthSystem,
          messages: healthMessages,
          timeoutMs,
          runner: this.cliRunner,
        });
      } else if (provider === "ollama" && !this.hasCustomDecisionFn) {
        await runOllamaDecision({
          baseUrl,
          model: modelName,
          system: healthSystem,
          messages: healthMessages,
          timeoutMs,
          fetchFn: this.fetchFn,
        });
      } else {
        const model = this.modelFactory({ provider, model: modelName, apiKey, baseUrl });
        await this.generateDecision({
          model,
          system: healthSystem,
          messages: healthMessages,
          timeoutMs,
        });
      }
      return { ok: true, message: "Connection successful", model: modelName, provider };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        model: modelName,
        provider,
      };
    }
  }

  async generatePlainText(
    system: string,
    userPrompt: string,
    options?: { source?: "rag" | "translator" | "djen"; checkPiiLeak?: boolean },
  ): Promise<string> {
    const settings = this.settingsService.getSettings();
    const sourceTag = options?.source ? `[${options.source.toUpperCase()}]` : "[PLAIN]";
    const maxOutputTokens = settings.ai.maxOutputTokens ?? 1024;
    const { error: guardError, reservedUsd } = this.reserveAiBudget(
      settings.ai.provider,
      settings.ai.model,
      settings.ai.dailyCostLimitUsd ?? 5,
      system.length + userPrompt.length,
      maxOutputTokens,
    );
    if (guardError) {
      this.recordAudit({
        conversationId: null,
        channel: "test",
        mode: settings.operation.mode,
        provider: settings.ai.provider,
        model: settings.ai.model,
        action: "escalate",
        confidence: 0,
        reason: `${sourceTag} ${guardError}`,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        guardrailBlocked: false,
        guardrailReason: null,
        piiMasked: false,
        simulatedReply: null,
      });
      throw new Error(guardError);
    }
    const apiKey = this.settingsService.getSecret(SECRET_NAMES.aiApiKey);
    const isLocalOllama =
      settings.ai.provider === "ollama" && isStrictLoopbackAiUrl(settings.ai.baseUrl);
    const shouldMask = settings.ai.piiMaskingEnabled && !isLocalOllama;
    const maskResult = shouldMask
      ? maskPii(userPrompt)
      : { maskedText: userPrompt, replacementsCount: 0 };
    const safePrompt = maskResult.maskedText;
    const piiMasked = maskResult.replacementsCount > 0;

    try {
      let text: string;
      let inputTokens = 0;
      let outputTokens = 0;

      if (settings.ai.provider === "cli") {
        const cliOut = await runCliPlainText({
          cliTool: settings.ai.cliTool ?? "antigravity",
          model: settings.ai.model,
          system,
          userPrompt: safePrompt,
          timeoutMs: settings.ai.timeoutMs,
          runner: this.cliRunner,
        });
        text = cliOut.text;
        inputTokens = cliOut.inputTokens;
        outputTokens = cliOut.outputTokens;
      } else if (settings.ai.provider === "ollama" && !this.hasCustomDecisionFn) {
        const ollamaOut = await runOllamaPlainText({
          baseUrl: settings.ai.baseUrl,
          model: settings.ai.model,
          system,
          userPrompt: safePrompt,
          timeoutMs: Math.max(settings.ai.timeoutMs, 60000),
          maxOutputTokens: settings.ai.maxOutputTokens ?? 1024,
          fetchFn: this.fetchFn,
        });
        text = ollamaOut.text;
        inputTokens = ollamaOut.inputTokens;
        outputTokens = ollamaOut.outputTokens;
      } else {
        const model = this.modelFactory({
          provider: settings.ai.provider,
          model: settings.ai.model,
          apiKey,
          baseUrl: settings.ai.baseUrl,
        });
        const result = await generateText({
          model,
          system,
          prompt: safePrompt,
          maxOutputTokens: settings.ai.maxOutputTokens ?? 1024,
          abortSignal: AbortSignal.timeout(settings.ai.timeoutMs),
        });
        text = result.text.trim();
        inputTokens = result.usage?.inputTokens ?? 0;
        outputTokens = result.usage?.outputTokens ?? 0;
      }

      const estimatedCostUsd = estimateCostUsd(
        settings.ai.provider,
        settings.ai.model,
        inputTokens,
        outputTokens,
      );

      let guardrailBlocked = false;
      let guardrailReason: string | null = null;
      if (options?.checkPiiLeak && /\[(CPF|CNPJ|PROCESSO_CNJ|TELEFONE|EMAIL)\]/.test(text)) {
        guardrailBlocked = true;
        guardrailReason = "leaked_pii_placeholder";
      }

      this.recordAudit({
        conversationId: null,
        channel: "test",
        mode: settings.operation.mode,
        provider: settings.ai.provider,
        model: settings.ai.model,
        action: guardrailBlocked ? "escalate" : "draft",
        confidence: guardrailBlocked ? 0 : 1,
        reason: guardrailBlocked
          ? `${sourceTag} Guardrail bloqueou placeholder PII na saída`
          : `${sourceTag} Geração de texto auxiliar concluída`,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
        guardrailBlocked,
        guardrailReason,
        piiMasked,
        simulatedReply: text.slice(0, 1200),
      });

      if (guardrailBlocked) {
        throw new Error("Guardrail blocked leaked PII placeholder in generated text");
      }

      return text;
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      if (!errMsg.includes("Guardrail blocked leaked PII placeholder")) {
        this.recordAudit({
          conversationId: null,
          channel: "test",
          mode: settings.operation.mode,
          provider: settings.ai.provider,
          model: settings.ai.model,
          action: "escalate",
          confidence: 0,
          reason: `${sourceTag} AI error: ${errMsg}`,
          inputTokens: 0,
          outputTokens: 0,
          estimatedCostUsd: 0,
          guardrailBlocked: false,
          guardrailReason: null,
          piiMasked,
          simulatedReply: null,
        });
      }
      throw error;
    } finally {
      this.releaseAiBudget(reservedUsd);
    }
  }

  private recordAudit(entry: Omit<AIAuditLog, "id" | "promptVersion" | "createdAt">): AIAuditLog {
    return insertAuditLog(this.db, entry);
  }

  listAuditLogs(limit = 100): AIAuditLog[] {
    return queryAuditLogs(this.db, limit);
  }

  getAuditSummary(): AIAuditSummary {
    return queryAuditSummary(this.db);
  }
}
