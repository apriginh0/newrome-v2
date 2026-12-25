import { useCallback, useEffect, useState } from "react";
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  CaseReminder,
  CaseReminderKind,
  ChannelType,
  Client,
  LegalCase,
  LegalCaseStatus,
} from "@newrome/shared";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState } from "../components/EmptyState";
import type { PageId } from "../components/Sidebar";
import { CardSkeleton } from "../components/Skeleton";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { formatCivilDate, isCivilDateOverdue } from "../lib/format";
import { DjenSyncPanel } from "./cases/DjenSyncPanel";

interface CasesPageProps {
  api: ApiClient;
  onDraftCreated?: () => void;
  onNavigate?: (page: PageId) => void;
}

export function CasesPage({ api, onDraftCreated, onNavigate }: CasesPageProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();

  const [cases, setCases] = useState<LegalCase[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [upcoming, setUpcoming] = useState<CaseReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingCase, setSavingCase] = useState(false);
  const [savingReminder, setSavingReminder] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | LegalCaseStatus>("");

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [reminders, setReminders] = useState<CaseReminder[]>([]);

  // Case form
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [cnjNumber, setCnjNumber] = useState("");
  const [court, setCourt] = useState("");
  const [area, setArea] = useState("");
  const [clientId, setClientId] = useState("");
  const [opposingParty, setOpposingParty] = useState("");
  const [notes, setNotes] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<LegalCase | null>(null);
  const [deleteReminderTarget, setDeleteReminderTarget] = useState<CaseReminder | null>(null);

  // Translator
  const [movementInput, setMovementInput] = useState("");
  const [translatedPreview, setTranslatedPreview] = useState<string | null>(null);
  const [draftChannel, setDraftChannel] = useState<ChannelType>("whatsapp");
  const [translating, setTranslating] = useState(false);
  const [syncingDatajud, setSyncingDatajud] = useState(false);

  // Reminder form
  const [remTitle, setRemTitle] = useState("");
  const [remDueAt, setRemDueAt] = useState("");
  const [remKind, setRemKind] = useState<CaseReminderKind>("deadline");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [caseList, clientList, upcomingList] = await Promise.all([
        api.listCases({
          search: search || undefined,
          status: statusFilter || undefined,
        }),
        api.listClients(),
        api.listUpcomingReminders(14),
      ]);
      setCases(caseList);
      setClients(clientList);
      setUpcoming(upcomingList);
      setSelectedCaseId((prev) =>
        prev && caseList.some((c) => c.id === prev) ? prev : (caseList[0]?.id ?? null),
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("common.loadError"));
    } finally {
      setLoading(false);
    }
  }, [api, search, statusFilter, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedCase = cases.find((c) => c.id === selectedCaseId) ?? null;

  const loadReminders = useCallback(
    async (caseId: string) => {
      try {
        const list = await api.listCaseReminders(caseId);
        setReminders(list);
      } catch {
        setReminders([]);
      }
    },
    [api],
  );

  useEffect(() => {
    if (!selectedCase) {
      setReminders([]);
      setMovementInput("");
      setTranslatedPreview(null);
      return;
    }
    setMovementInput(selectedCase.lastMovementText ?? "");
    setTranslatedPreview(null);
    void loadReminders(selectedCase.id);
  }, [selectedCase, loadReminders]);

  const resetCaseForm = () => {
    setEditingId(null);
    setTitle("");
    setCnjNumber("");
    setCourt("");
    setArea("");
    setClientId("");
    setOpposingParty("");
    setNotes("");
    setShowForm(false);
  };

  const startEditCase = (item: LegalCase) => {
    setEditingId(item.id);
    setTitle(item.title);
    setCnjNumber(item.cnjNumber ?? "");
    setCourt(item.court ?? "");
    setArea(item.area ?? "");
    setClientId(item.clientId ?? "");
    setOpposingParty(item.opposingParty ?? "");
    setNotes(item.notes ?? "");
    setShowForm(true);
  };

  const handleSaveCase = async () => {
    if (!title.trim() || savingCase) return;
    setSavingCase(true);
    try {
      const payload = {
        title: title.trim(),
        cnjNumber: cnjNumber.trim() || null,
        court: court.trim() || null,
        area: area.trim() || null,
        clientId: clientId || null,
        opposingParty: opposingParty.trim() || null,
        notes: notes.trim() || null,
      };
      if (editingId) {
        await api.updateCase(editingId, payload);
      } else {
        const created = await api.createCase(payload);
        setSelectedCaseId(created.id);
      }
      resetCaseForm();
      toast.success(t("cases.savedToast"));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingCase(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteCase(deleteTarget.id);
      toast.success(t("cases.deletedToast"));
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSyncDatajud = async () => {
    if (!selectedCase) return;
    setSyncingDatajud(true);
    try {
      const res = await api.syncCaseDatajud(selectedCase.id);
      if (res.ok) {
        toast.success(res.message);
        if (res.lastMovementText) setMovementInput(res.lastMovementText);
        await loadAll();
      } else {
        toast.warning(res.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncingDatajud(false);
    }
  };

  const handleTranslate = async (createCopilotDraft: boolean) => {
    if (!selectedCase || !movementInput.trim()) return;
    setTranslating(true);
    try {
      const res = await api.translateCaseMovement(selectedCase.id, {
        movementText: movementInput.trim(),
        createCopilotDraft,
        channel: draftChannel,
      });
      setTranslatedPreview(res.translatedText);
      if (res.draftId) {
        toast.success(t("cases.draftCreatedToast"));
        onDraftCreated?.();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setTranslating(false);
    }
  };

  const handleAddReminder = async () => {
    if (!selectedCase || !remTitle.trim() || !remDueAt || savingReminder) return;
    setSavingReminder(true);
    try {
      // Preserve timezone-neutral YYYY-MM-DD civil date so Brazil (UTC-3) never shifts to previous day
      await api.createCaseReminder(selectedCase.id, {
        title: remTitle.trim(),
        dueAt: remDueAt,
        kind: remKind,
      });
      setRemTitle("");
      setRemDueAt("");
      toast.success(t("cases.reminderSaved"));
      await Promise.all([loadReminders(selectedCase.id), loadAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingReminder(false);
    }
  };

  const handleToggleReminder = async (rem: CaseReminder) => {
    try {
      await api.updateCaseReminder(rem.id, { completed: !rem.completed });
      if (selectedCase) {
        await Promise.all([loadReminders(selectedCase.id), loadAll()]);
      } else {
        await loadAll();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteReminder = async (remId: string) => {
    try {
      await api.deleteCaseReminder(remId);
      if (selectedCase) {
        await Promise.all([loadReminders(selectedCase.id), loadAll()]);
      } else {
        await loadAll();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const locale = i18n.language.startsWith("en") ? "en-US" : "pt-BR";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t("cases.title")}</h1>
        <button
          type="button"
          onClick={() => {
            if (showForm && !editingId) {
              resetCaseForm();
            } else {
              resetCaseForm();
              setShowForm(true);
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-brand-700"
        >
          <Plus className="h-4 w-4" />
          {t("cases.newCase")}
        </button>
      </div>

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

      {/* DJEN / OAB Radar + DataJud Batch Sync */}
      <DjenSyncPanel api={api} onChanged={() => void loadAll()} onDraftCreated={onDraftCreated} />

      {/* Upcoming deadlines strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <CalendarClock className="h-4 w-4 text-brand-600 dark:text-brand-400" />
          <span>{t("cases.upcomingTitle")}</span>
        </div>
        {upcoming.length === 0 ? (
          <p className="text-xs text-slate-500">{t("cases.upcomingEmpty")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {upcoming.slice(0, 6).map((rem) => {
              const isOverdue = isCivilDateOverdue(rem.dueAt);
              return (
                <button
                  key={rem.id}
                  type="button"
                  onClick={() => setSelectedCaseId(rem.caseId)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                    isOverdue
                      ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                      : "border-slate-200 bg-slate-50 text-slate-800 hover:border-brand-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
                  }`}
                >
                  <span className="font-semibold">{formatCivilDate(rem.dueAt, locale)}</span>
                  <span>· {rem.title}</span>
                  {rem.caseTitle && <span className="opacity-70">({rem.caseTitle})</span>}
                  {isOverdue && (
                    <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {t("cases.overdue")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit form */}
      {showForm && (
        <section className="space-y-3 rounded-2xl border border-brand-200 bg-white p-5 shadow-2xs dark:border-brand-900/60 dark:bg-slate-900">
          <h2 className="text-base font-semibold">
            {editingId ? t("cases.editCase") : t("cases.newCase")}
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <input
              placeholder={t("cases.caseTitle")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              placeholder={t("cases.cnjNumber")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 font-mono text-sm dark:border-slate-700"
              value={cnjNumber}
              onChange={(e) => setCnjNumber(e.target.value)}
            />
            <select
              aria-label={t("cases.client")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            >
              <option value="">{t("cases.noClient")}</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              placeholder={t("cases.area")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
            <input
              placeholder={t("cases.court")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={court}
              onChange={(e) => setCourt(e.target.value)}
            />
            <input
              placeholder={t("cases.opposingParty")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={opposingParty}
              onChange={(e) => setOpposingParty(e.target.value)}
            />
          </div>
          <textarea
            rows={2}
            placeholder={t("cases.notes")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={savingCase}
              onClick={() => void handleSaveCase()}
              className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {t("common.save")}
            </button>
            <button
              type="button"
              onClick={resetCaseForm}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {t("common.cancel")}
            </button>
          </div>
        </section>
      )}

      {/* Main split: list + detail */}
      {loading ? (
        <CardSkeleton rows={4} />
      ) : cases.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title={t("cases.emptyTitle")}
          description={t("cases.emptyDescription")}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: searchable list */}
          <div className="space-y-3 lg:col-span-5">
            <div className="flex gap-2">
              <input
                placeholder={t("common.search")}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "" | LegalCaseStatus)}
              >
                <option value="">Todos</option>
                <option value="active">{t("cases.status.active")}</option>
                <option value="archived">{t("cases.status.archived")}</option>
                <option value="closed">{t("cases.status.closed")}</option>
              </select>
            </div>

            <div className="space-y-2">
              {cases.map((item) => {
                const selected = item.id === selectedCaseId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedCaseId(item.id)}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      selected
                        ? "border-brand-500 bg-brand-50/70 dark:border-brand-600 dark:bg-brand-950/30"
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{item.title}</div>
                        {item.cnjNumber && (
                          <div className="mt-0.5 font-mono text-xs text-slate-500">
                            {item.cnjNumber}
                          </div>
                        )}
                      </div>
                      {item.court && (
                        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {item.court}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {item.clientName && <span>{item.clientName}</span>}
                      {item.area && <span>· {item.area}</span>}
                      {(item.pendingRemindersCount ?? 0) > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                          {item.pendingRemindersCount} prazo(s)
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: selected case details */}
          {selectedCase && (
            <div className="space-y-4 lg:col-span-7">
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold">{selectedCase.title}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {selectedCase.cnjNumber && (
                        <span className="font-mono">{selectedCase.cnjNumber}</span>
                      )}
                      {selectedCase.court && <span>· {selectedCase.court}</span>}
                      {selectedCase.clientName && <span>· {selectedCase.clientName}</span>}
                      {selectedCase.opposingParty && (
                        <span>· vs. {selectedCase.opposingParty}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {selectedCase.cnjNumber && (
                      <button
                        type="button"
                        disabled={syncingDatajud}
                        onClick={() => void handleSyncDatajud()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${syncingDatajud ? "animate-spin" : ""}`}
                        />
                        {t("cases.syncDatajud")}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={t("common.edit")}
                      onClick={() => startEditCase(selectedCase)}
                      className="rounded-xl border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={t("common.delete")}
                      onClick={() => setDeleteTarget(selectedCase)}
                      className="rounded-xl border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {selectedCase.notes && (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                    {selectedCase.notes}
                  </p>
                )}
              </section>

              {/* Legal-to-plain-language translator */}
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                  <h3 className="text-sm font-semibold">{t("cases.translatorTitle")}</h3>
                </div>
                <p className="text-xs text-slate-500">{t("common.aiReviewNotice")}</p>
                <textarea
                  rows={3}
                  placeholder={t("cases.movementPlaceholder")}
                  className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
                  value={movementInput}
                  onChange={(e) => setMovementInput(e.target.value)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Channel"
                    className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    value={draftChannel}
                    onChange={(e) => setDraftChannel(e.target.value as ChannelType)}
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="email">E-mail</option>
                  </select>
                  <button
                    type="button"
                    disabled={translating || !movementInput.trim()}
                    onClick={() => void handleTranslate(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t("cases.translateOnly")}
                  </button>
                  <button
                    type="button"
                    disabled={translating || !movementInput.trim() || !selectedCase.clientId}
                    onClick={() => void handleTranslate(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {t("cases.translateAndDraft")}
                  </button>
                </div>

                {translatedPreview && (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                    <div className="text-xs font-semibold">{t("cases.translatedPreview")}</div>
                    <p className="whitespace-pre-wrap">{translatedPreview}</p>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate("copilot")}
                        className="text-xs font-semibold text-brand-700 underline dark:text-brand-300"
                      >
                        {t("nav.copilot")} →
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* Deadlines & Reminders */}
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h3 className="text-sm font-semibold">{t("cases.remindersTitle")}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{t("cases.remindersDisclaimer")}</p>
                </div>

                <div className="grid gap-2 sm:grid-cols-12">
                  <input
                    placeholder={t("cases.reminderTitle")}
                    className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-sm sm:col-span-5 dark:border-slate-700"
                    value={remTitle}
                    onChange={(e) => setRemTitle(e.target.value)}
                  />
                  <input
                    type="date"
                    className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-sm sm:col-span-3 dark:border-slate-700"
                    value={remDueAt}
                    onChange={(e) => setRemDueAt(e.target.value)}
                  />
                  <select
                    className="rounded-xl border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
                    value={remKind}
                    onChange={(e) => setRemKind(e.target.value as CaseReminderKind)}
                  >
                    <option value="deadline">{t("cases.reminderKind.deadline")}</option>
                    <option value="hearing">{t("cases.reminderKind.hearing")}</option>
                    <option value="meeting">{t("cases.reminderKind.meeting")}</option>
                    <option value="task">{t("cases.reminderKind.task")}</option>
                  </select>
                  <button
                    type="button"
                    disabled={savingReminder}
                    onClick={() => void handleAddReminder()}
                    className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50 sm:col-span-2 dark:bg-slate-100 dark:text-slate-900"
                  >
                    {t("cases.addReminder")}
                  </button>
                </div>

                <div className="space-y-1.5">
                  {reminders.map((rem) => {
                    const isOverdue = !rem.completed && isCivilDateOverdue(rem.dueAt);
                    return (
                      <div
                        key={rem.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
                      >
                        <button
                          type="button"
                          onClick={() => void handleToggleReminder(rem)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          {rem.completed ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <span
                            className={`truncate ${rem.completed ? "text-slate-400 line-through" : ""}`}
                          >
                            {rem.title}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] dark:bg-slate-800">
                            {t(`cases.reminderKind.${rem.kind}`)}
                          </span>
                          <span
                            className={`shrink-0 text-xs ${
                              isOverdue ? "font-semibold text-rose-600" : "text-slate-500"
                            }`}
                          >
                            {formatCivilDate(rem.dueAt, locale)}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={t("common.delete")}
                          onClick={() => setDeleteReminderTarget(rem)}
                          className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title={t("cases.deleteConfirmTitle")}
        message={t("cases.deleteConfirmMessage")}
        confirmLabel={t("common.delete")}
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={deleteReminderTarget !== null}
        title={t("cases.deleteReminderTitle")}
        message={t("cases.deleteReminderMessage")}
        confirmLabel={t("common.delete")}
        variant="danger"
        onConfirm={() => {
          const target = deleteReminderTarget;
          setDeleteReminderTarget(null);
          if (target) void handleDeleteReminder(target.id);
        }}
        onCancel={() => setDeleteReminderTarget(null)}
      />
    </div>
  );
}
