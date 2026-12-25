import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BookOpen, Download, Pencil, Play, Search, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  AIDecisionAction,
  Guideline,
  GuidelineEvalCase,
  GuidelineEvalResult,
} from "@newrome/shared";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";

export function GuidelinesPage({ api }: { api: ApiClient }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [tab, setTab] = useState<"guidelines" | "evals">("guidelines");
  const [search, setSearch] = useState("");
  const [guidelines, setGuidelines] = useState<Guideline[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [category, setCategory] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [allowAutoReply, setAllowAutoReply] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "guideline" | "eval";
    id: string;
  } | null>(null);

  const [evals, setEvals] = useState<GuidelineEvalCase[]>([]);
  const [evalName, setEvalName] = useState("");
  const [evalInput, setEvalInput] = useState("");
  const [expectedAction, setExpectedAction] = useState<AIDecisionAction>("reply");
  const [expectedSubstring, setExpectedSubstring] = useState("");
  const [evalResults, setEvalResults] = useState<GuidelineEvalResult[] | null>(null);
  const [runningEvals, setRunningEvals] = useState(false);

  const loadGuidelines = useCallback(async () => {
    setGuidelines(await api.listGuidelines(search || undefined));
  }, [api, search]);

  const loadEvals = useCallback(async () => {
    setEvals(await api.listEvals());
  }, [api]);

  useEffect(() => {
    void loadGuidelines();
    void loadEvals();
  }, [loadGuidelines, loadEvals]);

  const resetGuidelineForm = () => {
    setEditingId(null);
    setTitle("");
    setQuestion("");
    setAnswer("");
    setCategory("");
    setEnabled(true);
    setAllowAutoReply(false);
  };

  const handleSubmitGuideline = async (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !answer.trim()) return;
    try {
      const payload = {
        title: title.trim() || undefined,
        question: question.trim(),
        answer: answer.trim(),
        category: category.trim() || undefined,
        enabled,
        allowAutoReply,
      };
      if (editingId) {
        await api.updateGuideline(editingId, payload);
      } else {
        await api.createGuideline(payload);
      }
      resetGuidelineForm();
      await loadGuidelines();
      toast.success(t("guidelines.savedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddEval = async (e: FormEvent) => {
    e.preventDefault();
    if (!evalName.trim() || !evalInput.trim()) return;
    try {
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
      toast.success(t("guidelines.savedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      if (target.kind === "guideline") {
        await api.deleteGuideline(target.id);
        if (editingId === target.id) resetGuidelineForm();
        await loadGuidelines();
      } else {
        await api.deleteEval(target.id);
        await loadEvals();
      }
      toast.info(t("guidelines.deletedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRunEvals = async () => {
    setRunningEvals(true);
    try {
      const report = await api.runEvals();
      setEvalResults(report.results);
      await loadEvals();
      toast.info(`${report.passed}/${report.total} ${t("guidelines.passed")}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningEvals(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await api.exportGuidelinesCsv();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `newrome-guidelines-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportCsv = async (file: File) => {
    try {
      const text = await file.text();
      const res = await api.importGuidelinesCsv(text);
      await loadGuidelines();
      toast.success(
        t("guidelines.csvImportedToast", { imported: res.imported, skipped: res.skipped }),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("guidelines.title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "guidelines" && (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  aria-label={t("common.search")}
                  className="w-48 rounded-xl border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-sm dark:border-slate-700 dark:bg-slate-900"
                  placeholder={t("common.search")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {t("guidelines.importCsv")}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImportCsv(file);
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                {t("guidelines.exportCsv")}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setTab("guidelines")}
            className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
              tab === "guidelines"
                ? "bg-brand-600 text-white"
                : "border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            }`}
          >
            {t("guidelines.tabGuidelines")}
          </button>
          <button
            type="button"
            onClick={() => setTab("evals")}
            className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
              tab === "evals"
                ? "bg-brand-600 text-white"
                : "border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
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
              <EmptyState
                icon={BookOpen}
                title={t("common.empty")}
                description={t("guidelines.emptyDescription")}
              />
            ) : (
              guidelines.map((g) => (
                <div
                  key={g.id}
                  className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{g.title || g.question}</p>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          g.enabled
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                      >
                        {g.enabled ? t("common.enabled") : t("common.disabled")}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          g.allowAutoReply !== false
                            ? "bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        }`}
                      >
                        {g.allowAutoReply !== false
                          ? t("guidelines.autoReplyBadge")
                          : t("guidelines.copilotOnlyBadge")}
                      </span>
                    </div>
                    {g.title && g.title !== g.question && (
                      <p className="text-xs font-medium text-slate-500">{g.question}</p>
                    )}
                    <p className="text-slate-600 dark:text-slate-300">{g.answer}</p>
                    {g.category && (
                      <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
                        {g.category}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      aria-label={t("common.edit")}
                      onClick={() => {
                        setEditingId(g.id);
                        setTitle(g.title);
                        setQuestion(g.question);
                        setAnswer(g.answer);
                        setCategory(g.category ?? "");
                        setEnabled(g.enabled);
                        setAllowAutoReply(g.allowAutoReply !== false);
                      }}
                      className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={t("common.delete")}
                      onClick={() => setDeleteTarget({ kind: "guideline", id: g.id })}
                      className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSubmitGuideline}
            className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-semibold">
              {editingId ? t("guidelines.editGuideline") : t("guidelines.newGuideline")}
            </h2>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("guidelines.titleField")}</span>
              <input
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("guidelines.question")}</span>
              <input
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("guidelines.answer")}</span>
              <textarea
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                rows={4}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("guidelines.category")}</span>
              <input
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              {t("guidelines.enabledToggle")}
            </label>
            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={allowAutoReply}
                onChange={(e) => setAllowAutoReply(e.target.checked)}
              />
              <span>{t("guidelines.allowAutoReplyToggle")}</span>
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                {editingId ? t("common.save") : t("common.create")}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetGuidelineForm}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                >
                  {t("common.cancel")}
                </button>
              )}
            </div>
          </form>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              disabled={runningEvals || evals.length === 0}
              onClick={() => void handleRunEvals()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {t("guidelines.runEvals")}
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              {evals.length === 0 ? (
                <EmptyState icon={BookOpen} title={t("common.empty")} />
              ) : (
                evals.map((c) => {
                  const res = evalResults?.find((r) => r.caseId === c.id);
                  const passed = res ? res.passed : c.lastPassed;
                  return (
                    <div
                      key={c.id}
                      className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{c.name}</span>
                          {passed !== null && (
                            <span
                              className={`rounded-md px-2 py-0.5 text-xs font-medium ${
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
                        aria-label={t("common.delete")}
                        onClick={() => setDeleteTarget({ kind: "eval", id: c.id })}
                        className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleAddEval}
              className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
            >
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("guidelines.evalName")}</span>
                <input
                  className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                  value={evalName}
                  onChange={(e) => setEvalName(e.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("guidelines.evalInput")}</span>
                <textarea
                  className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                  rows={2}
                  value={evalInput}
                  onChange={(e) => setEvalInput(e.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("guidelines.expectedAction")}</span>
                <select
                  className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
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
                  className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                  value={expectedSubstring}
                  onChange={(e) => setExpectedSubstring(e.target.value)}
                />
              </label>
              <button
                type="submit"
                className="w-full rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                {t("common.create")}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === "eval"
            ? t("confirm.deleteEvalTitle")
            : t("confirm.deleteGuidelineTitle")
        }
        message={
          deleteTarget?.kind === "eval"
            ? t("confirm.deleteEvalMessage")
            : t("confirm.deleteGuidelineMessage")
        }
        confirmLabel={t("common.delete")}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
