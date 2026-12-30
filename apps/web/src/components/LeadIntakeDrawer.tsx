import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileSignature, Send, Upload, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  hasPermissionLevel,
  type ClientFile,
  type ClientFolderSummary,
  type ContractTemplate,
  type Lead,
  type LeadQualification,
  type SignatureMethod,
  type TeamUser,
} from "@newrome/shared";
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

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
    reader.readAsDataURL(file);
  });
}

export function LeadIntakeDrawer({
  api,
  lead,
  currentUser,
  onClose,
  onUpdated,
}: {
  api: ApiClient;
  lead: Lead;
  currentUser?: TeamUser | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [contracts, setContracts] = useState<ContractTemplate[]>([]);
  const [contractId, setContractId] = useState(lead.contractTemplateId ?? "");
  const [useOriginalPdf, setUseOriginalPdf] = useState(false);
  const [officeCity, setOfficeCity] = useState("");
  const [sigMethod, setSigMethod] = useState<SignatureMethod>("whatsapp_photo");
  const [folderFiles, setFolderFiles] = useState<ClientFile[]>([]);
  const [selectedSignedFileId, setSelectedSignedFileId] = useState("");
  const [inlineSignedFile, setInlineSignedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const initialQual = parseQualification(lead.qualificationJson);
  const [fullName, setFullName] = useState(initialQual.fullName ?? lead.name);
  const [maritalStatus, setMaritalStatus] = useState(initialQual.maritalStatus ?? "");
  const [profession, setProfession] = useState(initialQual.profession ?? "");
  const [rg, setRg] = useState(initialQual.rg ?? "");
  const [cpf, setCpf] = useState(initialQual.cpf ?? "");
  const [address, setAddress] = useState(initialQual.address ?? "");

  const canConfirmSigned =
    !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_2");

  // Reset form fields whenever the selected lead or its stored qualification changes (anti-PII leak)
  useEffect(() => {
    const q = parseQualification(lead.qualificationJson);
    setFullName(q.fullName ?? lead.name);
    setMaritalStatus(q.maritalStatus ?? "");
    setProfession(q.profession ?? "");
    setRg(q.rg ?? "");
    setCpf(q.cpf ?? "");
    setAddress(q.address ?? "");
    setContractId((cur) => lead.contractTemplateId ?? cur);
    setSelectedSignedFileId("");
    setInlineSignedFile(null);
  }, [lead.id, lead.name, lead.contractTemplateId, lead.qualificationJson]);

  useEffect(() => {
    void api
      .listContracts()
      .then((list) => {
        setContracts(list);
        setContractId((cur) => cur || (list[0]?.id ?? ""));
      })
      .catch(() => {});
  }, [api]);

  const handleFolderChanged = useCallback((summary: ClientFolderSummary) => {
    setFolderFiles(summary.files);
    setSelectedSignedFileId((cur) => {
      if (cur && summary.files.some((f) => f.id === cur)) return cur;
      const candidate = summary.files.find(
        (f) =>
          f.category === "Possível Contrato Assinado" ||
          f.category === "Contrato Assinado" ||
          /assinad/i.test(f.filename),
      );
      return candidate?.id ?? "";
    });
  }, []);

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
        officeCity: officeCity.trim() || undefined,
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
    if (inlineSignedFile && inlineSignedFile.size > 10 * 1024 * 1024) {
      toast.error(t("intake.fileTooLarge"));
      return;
    }
    setBusy(true);
    try {
      let contentBase64: string | undefined;
      if (sigMethod !== "in_person" && inlineSignedFile) {
        contentBase64 = await fileToBase64(inlineSignedFile);
      }
      await api.confirmSignedContract(lead.id, {
        signatureMethod: sigMethod,
        fileId:
          sigMethod !== "in_person" && !inlineSignedFile && selectedSignedFileId
            ? selectedSignedFileId
            : undefined,
        filename: sigMethod !== "in_person" ? inlineSignedFile?.name : undefined,
        mimeType:
          sigMethod !== "in_person" && inlineSignedFile?.type ? inlineSignedFile.type : undefined,
        contentBase64,
        createInitialCase: true,
      });
      setInlineSignedFile(null);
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
          <input
            placeholder={t("intake.officeCityPlaceholder")}
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
            value={officeCity}
            onChange={(e) => setOfficeCity(e.target.value)}
          />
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
      {canConfirmSigned && lead.stage !== "won" && (
        <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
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

            {sigMethod !== "in_person" && (
              <>
                {folderFiles.length > 0 && (
                  <select
                    aria-label={t("intake.selectSignedFileLabel")}
                    className="rounded-xl border border-emerald-300 bg-white px-2.5 py-1.5 text-xs dark:border-emerald-800 dark:bg-slate-900"
                    value={inlineSignedFile ? "" : selectedSignedFileId}
                    onChange={(e) => {
                      setSelectedSignedFileId(e.target.value);
                      if (e.target.value) setInlineSignedFile(null);
                    }}
                  >
                    <option value="">{t("intake.noSignedFileSelected")}</option>
                    {folderFiles.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.filename} ({f.category})
                      </option>
                    ))}
                  </select>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200">
                  <Upload className="h-3.5 w-3.5" />
                  {inlineSignedFile ? inlineSignedFile.name : t("intake.uploadSignedFileBtn")}
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setInlineSignedFile(f);
                    }}
                  />
                </label>
              </>
            )}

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
        currentUser={currentUser}
        onFolderChanged={handleFolderChanged}
      />
    </section>
  );
}
