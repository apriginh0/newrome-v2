import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  FileSignature,
  KanbanSquare,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  hasPermissionLevel,
  type Lead,
  type LeadStage,
  type LeadUrgency,
  type TeamUser,
} from "@newrome/shared";
import { ConfirmModal } from "../components/ConfirmModal";
import { ContractsLibraryTab, IntakePlaybooksTab } from "../components/ContractsAndPlaybooksPanel";
import { EmptyState } from "../components/EmptyState";
import { LeadIntakeDrawer } from "../components/LeadIntakeDrawer";
import { CardSkeleton } from "../components/Skeleton";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { LeadFormSection, type LeadFormValues } from "./crm/LeadFormSection";

type CrmSubTab = "board" | "contracts" | "playbooks";

const STAGES: readonly LeadStage[] = ["new", "triage", "meeting", "proposal", "won", "lost"];

const INITIAL_FORM_VALUES: LeadFormValues = {
  name: "",
  phone: "",
  email: "",
  area: "",
  source: "whatsapp",
  urgency: "medium",
  estimatedValue: "",
  notes: "",
};

function urgencyBadgeClass(urgency: LeadUrgency): string {
  if (urgency === "high") {
    return "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200";
  }
  if (urgency === "low") {
    return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
  }
  return "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200";
}

export function CrmPage({ api, currentUser }: { api: ApiClient; currentUser?: TeamUser | null }) {
  const { t } = useTranslation();
  const toast = useToast();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [subTab, setSubTab] = useState<CrmSubTab>("board");
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<LeadFormValues>(INITIAL_FORM_VALUES);
  const [saving, setSaving] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);

  const canOperateLead = !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_2");
  const canDeleteLead = !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_3");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await api.listLeads({ search: search || undefined });
      setLeads(list);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("common.loadError"));
    } finally {
      setLoading(false);
    }
  }, [api, search, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setFormValues(INITIAL_FORM_VALUES);
    setShowForm(false);
  };

  const startEdit = (lead: Lead) => {
    setEditingId(lead.id);
    setFormValues({
      name: lead.name,
      phone: lead.phone ?? "",
      email: lead.email ?? "",
      area: lead.area ?? "",
      source: lead.source,
      urgency: lead.urgency,
      estimatedValue: lead.estimatedValueBrl !== null ? String(lead.estimatedValueBrl) : "",
      notes: lead.notes ?? "",
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!formValues.name.trim() || saving) return;
    setSaving(true);
    try {
      const parsedVal = formValues.estimatedValue.trim()
        ? Number(formValues.estimatedValue.replace(",", "."))
        : null;
      const payload = {
        name: formValues.name.trim(),
        phone: formValues.phone.trim() || null,
        email: formValues.email.trim() || null,
        area: formValues.area.trim() || null,
        source: formValues.source,
        urgency: formValues.urgency,
        estimatedValueBrl: parsedVal !== null && Number.isFinite(parsedVal) ? parsedVal : null,
        notes: formValues.notes.trim() || null,
      };
      if (editingId) {
        await api.updateLead(editingId, payload);
      } else {
        await api.createLead(payload);
      }
      resetForm();
      toast.success(t("crm.savedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStage = async (lead: Lead, nextStage: LeadStage) => {
    try {
      await api.updateLead(lead.id, { stage: nextStage });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConvert = async (lead: Lead) => {
    if (convertingId) return;
    setConvertingId(lead.id);
    try {
      await api.convertLead(lead.id, { createInitialCase: true });
      toast.success(t("crm.convertedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setConvertingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteLead(deleteTarget.id);
      setDeleteTarget(null);
      toast.info(t("crm.deletedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const selectedLead = selectedLeadId ? (leads.find((l) => l.id === selectedLeadId) ?? null) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">{t("crm.title")}</h1>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab("board")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                subTab === "board"
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <KanbanSquare className="h-3.5 w-3.5" />
              {t("intake.tabs.board")}
            </button>
            <button
              type="button"
              onClick={() => setSubTab("contracts")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                subTab === "contracts"
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <FileSignature className="h-3.5 w-3.5" />
              {t("intake.tabs.contracts")}
            </button>
            <button
              type="button"
              onClick={() => setSubTab("playbooks")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                subTab === "playbooks"
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              {t("intake.tabs.playbooks")}
            </button>
          </div>
        </div>
        {subTab === "board" && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              placeholder={t("common.search")}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              type="button"
              onClick={() => {
                if (showForm && editingId) {
                  resetForm();
                  setShowForm(true);
                } else {
                  setShowForm((v) => !v);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" />
              {t("crm.newLead")}
            </button>
          </div>
        )}
      </div>

      {subTab === "contracts" && <ContractsLibraryTab api={api} currentUser={currentUser} />}
      {subTab === "playbooks" && <IntakePlaybooksTab api={api} currentUser={currentUser} />}
      {subTab === "board" && selectedLead && (
        <LeadIntakeDrawer
          key={selectedLead.id}
          api={api}
          lead={selectedLead}
          currentUser={currentUser}
          onClose={() => setSelectedLeadId(null)}
          onUpdated={load}
        />
      )}

      {subTab === "board" && loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
          >
            {t("common.retry")}
          </button>
        </div>
      )}

      {subTab === "board" && showForm && (
        <LeadFormSection
          editingId={editingId}
          values={formValues}
          saving={saving}
          onChange={(patch) => setFormValues((prev) => ({ ...prev, ...patch }))}
          onSave={() => void handleSave()}
          onCancel={resetForm}
        />
      )}

      {subTab === "board" &&
        (loading ? (
          <CardSkeleton rows={4} />
        ) : leads.length === 0 ? (
          <EmptyState
            icon={KanbanSquare}
            title={t("crm.emptyTitle")}
            description={t("crm.emptyDescription")}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {STAGES.map((stage) => {
              const items = leads.filter((l) => l.stage === stage);
              return (
                <section
                  key={stage}
                  className="flex flex-col space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">{t(`crm.stages.${stage}`)}</h2>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {items.map((lead) => (
                      <article
                        key={lead.id}
                        className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold">{lead.name}</div>
                            <div className="text-slate-500">
                              {[lead.area, t(`crm.source.${lead.source}`)]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </div>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${urgencyBadgeClass(lead.urgency)}`}
                          >
                            {t(`crm.urgency.${lead.urgency}`)}
                          </span>
                        </div>
                        {lead.estimatedValueBrl !== null && (
                          <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            R$ {lead.estimatedValueBrl.toLocaleString("pt-BR")}
                          </div>
                        )}
                        {lead.notes && (
                          <p className="line-clamp-2 text-slate-600 dark:text-slate-300">
                            {lead.notes}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          {canOperateLead ? (
                            <div className="flex items-center gap-1">
                              {STAGES.indexOf(lead.stage) > 0 && (
                                <button
                                  type="button"
                                  aria-label={t("crm.movePrevStage")}
                                  title={t("crm.movePrevStage")}
                                  onClick={() => {
                                    const prev = STAGES[STAGES.indexOf(lead.stage) - 1];
                                    if (prev) void handleMoveStage(lead, prev);
                                  }}
                                  className="rounded-lg border border-slate-300 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  <ArrowLeft className="h-3 w-3" />
                                </button>
                              )}
                              <select
                                aria-label={t("crm.stageSelectLabel", { name: lead.name })}
                                className="rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                value={lead.stage}
                                onChange={(e) =>
                                  void handleMoveStage(lead, e.target.value as LeadStage)
                                }
                              >
                                {STAGES.map((s) => (
                                  <option key={s} value={s}>
                                    {t(`crm.stages.${s}`)}
                                  </option>
                                ))}
                              </select>
                              {STAGES.indexOf(lead.stage) < STAGES.length - 1 && (
                                <button
                                  type="button"
                                  aria-label={t("crm.moveNextStage")}
                                  title={t("crm.moveNextStage")}
                                  onClick={() => {
                                    const next = STAGES[STAGES.indexOf(lead.stage) + 1];
                                    if (next) void handleMoveStage(lead, next);
                                  }}
                                  className="rounded-lg border border-slate-300 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {t(`crm.stages.${lead.stage}`)}
                            </span>
                          )}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedLeadId((cur) => (cur === lead.id ? null : lead.id))
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-brand-300 bg-brand-50 px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/50 dark:text-brand-300"
                            >
                              <FileSignature className="h-3 w-3" />
                              {t("intake.openFolderContractBtn")}
                            </button>
                            {canOperateLead && !lead.clientId && lead.stage !== "lost" && (
                              <button
                                type="button"
                                disabled={convertingId === lead.id}
                                onClick={() => void handleConvert(lead)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <UserCheck className="h-3 w-3" />
                                {t("crm.convertBtn")}
                              </button>
                            )}
                            {canOperateLead && (
                              <button
                                type="button"
                                aria-label={t("common.edit")}
                                onClick={() => startEdit(lead)}
                                className="rounded-lg p-1 text-slate-400 hover:text-brand-600"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDeleteLead && (
                              <button
                                type="button"
                                aria-label={t("common.delete")}
                                onClick={() => setDeleteTarget(lead)}
                                className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ))}

      <ConfirmModal
        open={deleteTarget !== null}
        title={t("crm.deleteConfirmTitle")}
        message={t("crm.deleteConfirmMessage")}
        confirmLabel={t("common.delete")}
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
