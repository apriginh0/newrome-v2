import { useEffect, useState } from "react";
import { CheckCircle2, FileSignature, Send, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ContractTemplate, Lead, LeadQualification, SignatureMethod } from "@newrome/shared";
import { ClientFilesChecklistPanel } from "./ClientFilesChecklistPanel";
import { useToast } from "./ToastProvider";
import type { ApiClient } from "../lib/api";

function parseQualification(raw?: string | null): LeadQualification {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as LeadQualification;
  } catch {
    return {};
  }
}

export function LeadIntakeDrawer({
  api,
  lead,
  onClose,
  onUpdated,
}: {
  api: ApiClient;
  lead: Lead;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [contracts, setContracts] = useState<ContractTemplate[]>([]);
  const [contractId, setContractId] = useState(lead.contractTemplateId ?? "");
  const [useOriginalPdf, setUseOriginalPdf] = useState(false);
  const [sigMethod, setSigMethod] = useState<SignatureMethod>("whatsapp_photo");
  const [busy, setBusy] = useState(false);

  const initialQual = parseQualification(lead.qualificationJson);
  const [fullName, setFullName] = useState(initialQual.fullName ?? lead.name);
  const [maritalStatus, setMaritalStatus] = useState(initialQual.maritalStatus ?? "");
  const [profession, setProfession] = useState(initialQual.profession ?? "");
  const [rg, setRg] = useState(initialQual.rg ?? "");
  const [cpf, setCpf] = useState(initialQual.cpf ?? "");
  const [address, setAddress] = useState(initialQual.address ?? "");

  useEffect(() => {
    void api
      .listContracts()
      .then((list) => {
        setContracts(list);
        if (!contractId && list[0]) setContractId(list[0].id);
      })
      .catch(() => {});
  }, [api, contractId]);

  const handleSaveQualification = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.updateLeadQualification(lead.id, {
        contractTemplateId: contractId || null,
        qualification: {
          fullName: fullName.trim() || undefined,
          maritalStatus: maritalStatus.trim() || undefined,
          profession: profession.trim() || undefined,
          rg: rg.trim() || undefined,
          cpf: cpf.trim() || undefined,
          address: address.trim() || undefined,
        },
      });
      toast.success(t("intake.qualificationSavedToast"));
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePrepareProposal = async () => {
    if (!contractId || busy) return;
    setBusy(true);
    try {
      await api.updateLeadQualification(lead.id, {
        contractTemplateId: contractId,
        qualification: {
          fullName: fullName.trim() || undefined,
          maritalStatus: maritalStatus.trim() || undefined,
          profession: profession.trim() || undefined,
          rg: rg.trim() || undefined,
          cpf: cpf.trim() || undefined,
          address: address.trim() || undefined,
        },
      });
      await api.prepareContractProposal(lead.id, {
        contractTemplateId: contractId,
        useOriginalPdf,
      });
      toast.success(t("intake.proposalPreparedToast"));
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSigned = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.confirmSignedContract(lead.id, {
        signatureMethod: sigMethod,
        createInitialCase: true,
      });
      toast.success(t("intake.signedConfirmedToast"));
      await onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border-2 border-brand-300 bg-white p-5 shadow-sm dark:border-brand-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileSignature className="h-5 w-5 text-brand-600" />
          <div>
            <h2 className="text-base font-bold">
              {t("intake.leadWorkspaceTitle", { name: lead.name })}
            </h2>
            <p className="text-xs text-slate-500">
              {t(`crm.stages.${lead.stage}`)}
              {lead.area ? ` · ${lead.area}` : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label={t("common.cancel")}
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Qualification fields for filling the contract */}
      <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t("intake.qualificationHeading")}
        </h3>
        <div className="grid gap-2.5 md:grid-cols-3">
          <input
            placeholder={t("intake.qualFullName")}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
          <input
            placeholder={t("intake.qualMaritalStatus")}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
            value={maritalStatus}
            onChange={(e) => setMaritalStatus(e.target.value)}
          />
          <input
            placeholder={t("intake.qualProfession")}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
            value={profession}
            onChange={(e) => setProfession(e.target.value)}
          />
          <input
            placeholder={t("intake.qualRg")}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
            value={rg}
            onChange={(e) => setRg(e.target.value)}
          />
          <input
            placeholder={t("intake.qualCpf")}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
            value={cpf}
            onChange={(e) => setCpf(e.target.value)}
          />
          <input
            placeholder={t("intake.qualAddress")}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <select
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            value={contractId}
            onChange={(e) => setContractId(e.target.value)}
          >
            <option value="">{t("intake.selectContractOption")}</option>
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.area})
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={useOriginalPdf}
              onChange={(e) => setUseOriginalPdf(e.target.checked)}
            />
            {t("intake.useOriginalPdfLabel")}
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveQualification()}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {t("common.save")}
          </button>
          <button
            type="button"
            disabled={busy || !contractId}
            onClick={() => void handlePrepareProposal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {t("intake.prepareProposalBtn")}
          </button>
        </div>
      </div>

      {/* Confirm Signed Contract (Photo/Scan, Digital, or In-Person) -> Won + Client */}
      {lead.stage !== "won" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              {t("intake.confirmSignedTitle")}
            </h3>
            <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
              {t("intake.confirmSignedHint")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="rounded-xl border border-emerald-300 bg-white px-2.5 py-1.5 text-xs dark:border-emerald-800 dark:bg-slate-900"
              value={sigMethod}
              onChange={(e) => setSigMethod(e.target.value as SignatureMethod)}
            >
              <option value="whatsapp_photo">{t("intake.sigMethods.whatsapp_photo")}</option>
              <option value="email_scan">{t("intake.sigMethods.email_scan")}</option>
              <option value="digital_pdf">{t("intake.sigMethods.digital_pdf")}</option>
              <option value="in_person">{t("intake.sigMethods.in_person")}</option>
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmSigned()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t("intake.confirmSignedBtn")}
            </button>
          </div>
        </div>
      )}

      {/* Client / Lead Folder + Extensible Essential Checklist */}
      <ClientFilesChecklistPanel
        api={api}
        ownerType={lead.clientId ? "client" : "lead"}
        ownerId={lead.clientId ?? lead.id}
        ownerName={lead.name}
      />
    </section>
  );
}
