import { nanoid } from "nanoid";
import type {
  CreateGuidelineEvalCase,
  GuidelineEvalCase,
  GuidelineEvalResult,
} from "@newrome/shared";
import type { AIEngine } from "../ai/ai-engine.js";
import type { DatabaseDriver } from "../db/driver.js";

interface EvalRow {
  id: string;
  name: string;
  input_message: string;
  expected_action: GuidelineEvalCase["expectedAction"];
  expected_substring: string | null;
  last_passed: number | null;
  last_actual_action: GuidelineEvalCase["lastActualAction"];
  last_run_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapEval(row: EvalRow): GuidelineEvalCase {
  return {
    id: row.id,
    name: row.name,
    inputMessage: row.input_message,
    expectedAction: row.expected_action,
    expectedSubstring: row.expected_substring,
    lastPassed: row.last_passed === null ? null : row.last_passed === 1,
    lastActualAction: row.last_actual_action,
    lastRunAt: row.last_run_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class EvalService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly aiEngine: AIEngine,
  ) {}

  list(): GuidelineEvalCase[] {
    return this.db
      .all<EvalRow>("SELECT * FROM guideline_eval_cases ORDER BY created_at ASC")
      .map(mapEval);
  }

  getById(id: string): GuidelineEvalCase | null {
    const row = this.db.get<EvalRow>("SELECT * FROM guideline_eval_cases WHERE id = ?", id);
    return row ? mapEval(row) : null;
  }

  create(input: CreateGuidelineEvalCase): GuidelineEvalCase {
    const id = nanoid();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO guideline_eval_cases
       (id, name, input_message, expected_action, expected_substring, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.name.trim(),
      input.inputMessage.trim(),
      input.expectedAction,
      input.expectedSubstring?.trim() ? input.expectedSubstring.trim() : null,
      now,
      now,
    );
    const created = this.getById(id);
    if (!created) throw new Error("Failed to create eval case");
    return created;
  }

  delete(id: string): boolean {
    return this.db.run("DELETE FROM guideline_eval_cases WHERE id = ?", id).changes > 0;
  }

  async runAll(): Promise<{
    total: number;
    passed: number;
    failed: number;
    results: GuidelineEvalResult[];
  }> {
    const cases = this.list();
    const results: GuidelineEvalResult[] = [];
    let passedCount = 0;

    for (const c of cases) {
      const res = await this.aiEngine.evaluate({
        channel: "test",
        conversationId: null,
        incomingMessage: c.inputMessage,
        modeOverride: "simulation",
        persistAudit: false,
      });

      const actionMatches = res.decision.action === c.expectedAction;
      const substringMatches =
        !c.expectedSubstring ||
        (res.decision.replyText ?? "").toLowerCase().includes(c.expectedSubstring.toLowerCase());
      const passed = res.ok && actionMatches && substringMatches;

      let failureDetail: string | null = null;
      if (!res.ok) {
        failureDetail = res.errorMessage ?? "AI error";
      } else if (!actionMatches) {
        failureDetail = `Expected action "${c.expectedAction}", got "${res.decision.action}"`;
      } else if (!substringMatches) {
        failureDetail = `Reply did not contain expected substring "${c.expectedSubstring}"`;
      }

      const now = new Date().toISOString();
      this.db.run(
        `UPDATE guideline_eval_cases
         SET last_passed = ?, last_actual_action = ?, last_run_at = ?, updated_at = ?
         WHERE id = ?`,
        passed ? 1 : 0,
        res.decision.action,
        now,
        now,
        c.id,
      );

      if (passed) passedCount += 1;
      results.push({
        caseId: c.id,
        name: c.name,
        passed,
        expectedAction: c.expectedAction,
        actualAction: res.decision.action,
        confidence: res.decision.confidence,
        replyText: res.decision.replyText,
        reason: res.decision.reason,
        failureDetail,
      });
    }

    return {
      total: results.length,
      passed: passedCount,
      failed: results.length - passedCount,
      results,
    };
  }
}
