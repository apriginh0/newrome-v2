import { useCallback, useEffect, useState } from "react";
import { FileText, FolderSearch, Send, Sparkles, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AskDocumentsResponse, CaseDocument, LegalCase } from "@newrome/shared";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState } from "../components/EmptyState";
import { CardSkeleton } from "../components/Skeleton";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

export function DocumentsPage({ api }: { api: ApiClient }) {
  const { t } = useTranslation();
  const toast = useToast();

  const [docs, setDocs] = useState<CaseDocument[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CaseDocument | null>(null);

  // Upload form
  const [title, setTitle] = useState("");
  const [caseId, setCaseId] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [contentText, setContentText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  // RAG Q&A
  const [askCaseId, setAskCaseId] = useState("");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [ragResponse, setRagResponse] = useState<AskDocumentsResponse | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [docList, caseList] = await Promise.all([
        api.listDocuments({ search: search || undefined }),
        api.listCases(),
      ]);
      setDocs(docList);
      setCases(caseList);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("common.loadError"));
    } finally {
      setLoading(false);
    }
  }, [api, search, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleUpload = async () => {
    if (!title.trim() || saving) return;
    if (selectedFile && selectedFile.size > 5 * 1024 * 1024) {
      toast.error(t("documents.fileTooLarge"));
      return;
    }
    setSaving(true);
    try {
      const contentBase64 = selectedFile ? await fileToBase64(selectedFile) : undefined;
      const filename =
        selectedFile?.name || `${title.trim().slice(0, 40).replace(/\s+/g, "-")}.txt`;
      const tags = tagsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      await api.createDocument({
        title: title.trim(),
        filename,
        caseId: caseId || null,
        contentBase64,
        contentText: contentText.trim() || undefined,
        tags,
      });

      setTitle("");
      setCaseId("");
      setTagsText("");
      setContentText("");
      setSelectedFile(null);
      toast.success(t("documents.savedToast"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAsk = async () => {
    if (!question.trim() || asking) return;
    setAsking(true);
    try {
      const res = await api.askDocuments({
        question: question.trim(),
        caseId: askCaseId || null,
        includeOfficeLibrary: true,
      });
      setRagResponse(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setAsking(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteDocument(deleteTarget.id);
      setDeleteTarget(null);
      toast.info(t("documents.deletedToast"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold tracking-tight">{t("documents.title")}</h1>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
          >
            {t("common.retry")}
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Upload & Document List */}
        <div className="space-y-4 lg:col-span-6">
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">{t("documents.uploadSection")}</h2>
            <input
              placeholder={t("documents.docTitle")}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                aria-label={t("documents.caseScope")}
                className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                value={caseId}
                onChange={(e) => setCaseId(e.target.value)}
              >
                <option value="">{t("documents.officeLibrary")}</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <input
                placeholder={t("documents.tagsPlaceholder")}
                className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
            </div>
            <textarea
              rows={3}
              placeholder={t("documents.textPlaceholder")}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={contentText}
              onChange={(e) => setContentText(e.target.value)}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {selectedFile ? selectedFile.name : t("documents.selectFile")}
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (file && file.size > 5 * 1024 * 1024) {
                      toast.error(t("documents.fileTooLarge"));
                      e.target.value = "";
                      return;
                    }
                    setSelectedFile(file);
                  }}
                />
              </label>
              <button
                type="button"
                disabled={saving || !title.trim()}
                onClick={() => void handleUpload()}
                className="rounded-xl bg-brand-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {t("documents.uploadBtn")}
              </button>
            </div>
          </section>

          <section className="space-y-3">
            <input
              placeholder={t("common.search")}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {loading ? (
              <CardSkeleton rows={3} />
            ) : docs.length === 0 ? (
              <EmptyState
                icon={FolderSearch}
                title={t("documents.emptyTitle")}
                description={t("documents.emptyDescription")}
              />
            ) : (
              <div className="space-y-2">
                {docs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-sm shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <FileText className="h-4 w-4 shrink-0 text-brand-600" />
                        <span className="truncate">{doc.title}</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {doc.filename} · {doc.caseTitle ?? t("documents.officeLibrary")}
                      </div>
                      {doc.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {doc.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={t("common.delete")}
                      onClick={() => setDeleteTarget(doc)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Local RAG Q&A */}
        <section className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand-600 dark:text-brand-400" />
            <h2 className="text-base font-semibold">{t("documents.askTitle")}</h2>
          </div>
          <p className="text-xs text-slate-500">{t("common.aiReviewNotice")}</p>

          <select
            aria-label={t("documents.askFilterLabel")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            value={askCaseId}
            onChange={(e) => setAskCaseId(e.target.value)}
          >
            <option value="">{t("documents.officeLibrary")}</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              placeholder={t("documents.askPlaceholder")}
              className="flex-1 rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAsk();
              }}
            />
            <button
              type="button"
              disabled={asking || !question.trim()}
              onClick={() => void handleAsk()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {t("documents.askBtn")}
            </button>
          </div>

          {ragResponse && (
            <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/50 p-4 text-sm dark:border-brand-900/60 dark:bg-brand-950/20">
              <p className="whitespace-pre-wrap">{ragResponse.answer}</p>
              {ragResponse.sources.length > 0 && (
                <div className="space-y-1.5 border-t border-brand-200/70 pt-2.5 dark:border-brand-900/50">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {t("documents.sourcesTitle")}
                  </div>
                  {ragResponse.sources.map((src, idx) => (
                    <div
                      key={src.documentId}
                      className="rounded-lg bg-white/80 p-2 text-xs dark:bg-slate-900/70"
                    >
                      <div className="font-semibold">
                        [DOC {idx + 1}] {src.title} ({src.filename})
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-slate-500">{src.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title={t("documents.deleteConfirmTitle")}
        message={t("documents.deleteConfirmMessage")}
        confirmLabel={t("common.delete")}
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
