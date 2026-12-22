import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Play, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  AIDecisionAction,
  Guideline,
  GuidelineEvalCase,
  GuidelineEvalResult,
} from "@newrome/shared";
import type { ApiClient } from "../lib/api";

export function GuidelinesPage({ api }: { api: ApiClient }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"guidelines" | "evals">("guidelines");
  const [guidelines, setGuidelines] = useState<Guideline[]>([]);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [category, setCategory] = useState("");

  const [evals, setEvals] = useState<GuidelineEvalCase[]>([]);
  const [evalName, setEvalName] = useState("");
  const [evalInput, setEvalInput] = useState("");
  const [expectedAction, setExpectedAction] = useState<AIDecisionAction>("reply");
  const [expectedSubstring, setExpectedSubstring] = useState("");
  const [evalResults, setEvalResults] = useState<GuidelineEvalResult[] | null>(null);
  const [runningEvals, setRunningEvals] = useState(false);

  const loadGuidelines = useCallback(async () => {
    setGuidelines(await api.listGuidelines());
  }, [api]);

  const loadEvals = useCallback(async () => {
    setEvals(await api.listEvals());
  }, [api]);

  useEffect(() => {
    void loadGuidelines();
    void loadEvals();
  }, [loadGuidelines, loadEvals]);

  const handleAddGuideline = async (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !answer.trim()) return;
    await api.createGuideline({ question, answer, category: category || undefined });
    setQuestion("");
    setAnswer("");
    setCategory("");
    await loadGuidelines();
  };

  const handleAddEval = async (e: FormEvent) => {
    e.preventDefault();
    if (!evalName.trim() || !evalInput.trim()) return;
    await api.createEval({
      name: evalName,
      inputMessage: evalInput,
      expectedAction,
      expectedSubstring: expectedSubstring || null,
    });
    setEvalName("");
    setEvalInput("");
    setExpectedSubstring("");
    await loadEvals();
  };

  const handleRunEvals = async () => {
    setRunningEvals(true);
    try {
      const report = await api.runEvals();
      setEvalResults(report.results);
      await loadEvals();
    } finally {
      setRunningEvals(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("guidelines.title")}</h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("guidelines")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              tab === "guidelines"
                ? "bg-blue-600 text-white"
                : "border border-slate-300 dark:border-slate-700"
            }`}
          >
            {t("guidelines.tabGuidelines")}
          </button>
          <button
            type="button"
            onClick={() => setTab("evals")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              tab === "evals"
                ? "bg-blue-600 text-white"
                : "border border-slate-300 dark:border-slate-700"
            }`}
          >
            {t("guidelines.tabEvals")}
          </button>
        </div>
      </div>

      {tab === "guidelines" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {guidelines.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                {t("common.empty")}
              </p>
            ) : (
              guidelines.map((g) => (
                <div
                  key={g.id}
                  className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold">{g.question}</p>
                    <p className="text-slate-600 dark:text-slate-300">{g.answer}</p>
                    {g.category && (
                      <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
                        {g.category}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={t("common.delete")}
                    onClick={() => void api.deleteGuideline(g.id).then(loadGuidelines)}
                    className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleAddGuideline}
            className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("guidelines.question")}</span>
              <input
                className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("guidelines.answer")}</span>
              <textarea
                className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                rows={4}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("guidelines.category")}</span>
              <input
                className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              {t("common.create")}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              disabled={runningEvals || evals.length === 0}
              onClick={() => void handleRunEvals()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {t("guidelines.runEvals")}
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              {evals.map((c) => {
                const res = evalResults?.find((r) => r.caseId === c.id);
                const passed = res ? res.passed : c.lastPassed;
                return (
                  <div
                    key={c.id}
                    className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{c.name}</span>
                        {passed !== null && (
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-medium ${
                              passed
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                            }`}
                          >
                            {passed ? t("guidelines.passed") : t("guidelines.failed")}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{c.inputMessage}</p>
                      <p className="text-xs text-slate-500">
                        {t("guidelines.expectedAction")}: <strong>{c.expectedAction}</strong>
                        {c.expectedSubstring ? ` · "${c.expectedSubstring}"` : ""}
                      </p>
                      {res?.failureDetail && (
                        <p className="text-xs text-red-600">{res.failureDetail}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void api.deleteEval(c.id).then(loadEvals)}
                      className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleAddEval}
              className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("guidelines.evalName")}</span>
                <input
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                  value={evalName}
                  onChange={(e) => setEvalName(e.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("guidelines.evalInput")}</span>
                <textarea
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                  rows={2}
                  value={evalInput}
                  onChange={(e) => setEvalInput(e.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("guidelines.expectedAction")}</span>
                <select
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                  value={expectedAction}
                  onChange={(e) => setExpectedAction(e.target.value as AIDecisionAction)}
                >
                  <option value="reply">reply</option>
                  <option value="draft">draft</option>
                  <option value="ignore">ignore</option>
                  <option value="escalate">escalate</option>
                </select>
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("guidelines.expectedSubstring")}</span>
                <input
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                  value={expectedSubstring}
                  onChange={(e) => setExpectedSubstring(e.target.value)}
                />
              </label>
              <button
                type="submit"
                className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                {t("common.create")}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
