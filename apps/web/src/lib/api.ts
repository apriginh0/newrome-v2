import type {
  AIAuditLog,
  AIAuditSummary,
  AppSettings,
  AskDocumentsRequest,
  AskDocumentsResponse,
  AuthBootstrapStatus,
  CaseDocument,
  CaseReminder,
  ChannelState,
  CliToolId,
  CliToolStatus,
  Client,
  ClientChecklistItem,
  ClientErrorReport,
  ClientFile,
  ClientFolderSummary,
  ConfirmSignedContractRequest,
  ContractTemplate,
  Conversation,
  ConvertLeadRequest,
  ConvertLeadResponse,
  CreateCaseDocument,
  CreateCaseReminder,
  CreateChecklistItemRequest,
  CreateClient,
  CreateContractTemplate,
  CreateGuideline,
  CreateGuidelineEvalCase,
  CreateIntakePlaybook,
  CreateLead,
  CreateLegalCase,
  CreateTeamUser,
  CreateTemplate,
  CsvImportResult,
  DatajudBatchSyncResult,
  DatajudSyncResult,
  DjenPublication,
  DjenPublicationStatus,
  DjenSyncRequest,
  DjenSyncResult,
  DjenSyncStatus,
  EncryptedBackupEnvelope,
  Guideline,
  GuidelineEvalCase,
  GuidelineEvalResult,
  IntakePlaybook,
  Lead,
  LeadStage,
  LegalCase,
  LegalCaseStatus,
  LoginResponse,
  Message,
  NetworkStatus,
  OllamaInstallProgress,
  OllamaSystemStatus,
  PrepareContractProposalRequest,
  UpdateChecklistItemRequest,
  UpdateClientFileRequest,
  UpdateContractTemplate,
  UpdateIntakePlaybook,
  UpdateLeadQualificationRequest,
  UploadClientFileRequest,
  PendingDraft,
  PlanCapabilities,
  RetentionRunResult,
  TeamUser,
  Template,
  TemplateDispatchLog,
  TranslateMovementRequest,
  TranslateMovementResponse,
  UpdateCaseReminder,
  UpdateClient,
  UpdateGuideline,
  UpdateLead,
  UpdateLegalCase,
  UpdateSettings,
  UpdateTeamUser,
  UpdateTemplate,
  WsEvent,
} from "@newrome/shared";

export interface AuthConfig {
  baseUrl: string;
  token: string;
}

export interface DiagnosticLogEntry {
  timestamp: string;
  level: "info" | "warn" | "error";
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}

export interface ServerStatus {
  version: string;
  mode: AppSettings["operation"]["mode"];
  panicPaused: boolean;
  channels: Record<"email" | "whatsapp", ChannelState>;
  pendingDraftsCount: number;
  teamMode?: boolean;
  currentUser?: TeamUser | null;
  language?: AppSettings["general"]["language"];
  theme?: AppSettings["general"]["theme"];
  lastBackupExportedAt?: string | null;
  security: AppSettings["security"];
  capabilities?: PlanCapabilities;
}

export async function fetchBootstrapStatus(baseUrl: string): Promise<AuthBootstrapStatus> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const res = await fetch(`${cleanBase}/api/auth/bootstrap-status`);
  if (!res.ok) {
    return { teamMode: false };
  }
  return (await res.json()) as AuthBootstrapStatus;
}

export async function loginWithPassword(
  baseUrl: string,
  username: string,
  password: string,
): Promise<LoginResponse> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const res = await fetch(`${cleanBase}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) message = err.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return (await res.json()) as LoginResponse;
}

export class ApiClient {
  constructor(private readonly auth: AuthConfig) {}

  private url(path: string): string {
    const cleanBase = this.auth.baseUrl.replace(/\/+$/, "");
    return `${cleanBase}${path}`;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(this.url(path), {
      ...init,
      headers: {
        Authorization: `Bearer ${this.auth.token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        const err = (await res.json()) as { error?: string };
        if (err.error) message = err.error;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(message);
    }
    return (await res.json()) as T;
  }

  private async requestText(path: string, init?: RequestInit): Promise<string> {
    const res = await fetch(this.url(path), {
      ...init,
      headers: {
        Authorization: `Bearer ${this.auth.token}`,
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  }

  getStatus(backgroundPoll = false): Promise<ServerStatus> {
    return this.request("/api/status", {
      headers: backgroundPoll ? { "X-Background-Poll": "1" } : undefined,
    });
  }

  togglePanic(paused: boolean): Promise<{ paused: boolean; cancelledQueued: number }> {
    return this.request("/api/panic", { method: "POST", body: JSON.stringify({ paused }) });
  }

  // Clients
  listClients(search?: string): Promise<Client[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : "";
    return this.request(`/api/clients${qs}`);
  }
  createClient(data: CreateClient): Promise<Client> {
    return this.request("/api/clients", { method: "POST", body: JSON.stringify(data) });
  }
  updateClient(id: string, data: UpdateClient): Promise<Client> {
    return this.request(`/api/clients/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }
  deleteClient(
    id: string,
    purgeHistory = false,
  ): Promise<{
    deleted: boolean;
    purgedConversations?: number;
    purgedMessages?: number;
    purgedCases?: number;
    purgedDocuments?: number;
    purgedLeads?: number;
  }> {
    const qs = purgeHistory ? "?purgeHistory=true" : "";
    return this.request(`/api/clients/${id}${qs}`, { method: "DELETE" });
  }
  exportClientDossier(id: string): Promise<Record<string, unknown>> {
    return this.request(`/api/clients/${id}/export`);
  }
  exportClientsCsv(): Promise<string> {
    return this.requestText("/api/clients/export-csv");
  }
  importClientsCsv(csv: string): Promise<CsvImportResult> {
    return this.request("/api/clients/import-csv", {
      method: "POST",
      body: JSON.stringify({ csv }),
    });
  }

  // Guidelines & Evals
  listGuidelines(search?: string): Promise<Guideline[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : "";
    return this.request(`/api/guidelines${qs}`);
  }
  exportGuidelinesCsv(): Promise<string> {
    return this.requestText("/api/guidelines/export-csv");
  }
  importGuidelinesCsv(csv: string): Promise<CsvImportResult> {
    return this.request("/api/guidelines/import-csv", {
      method: "POST",
      body: JSON.stringify({ csv }),
    });
  }
  createGuideline(data: CreateGuideline): Promise<Guideline> {
    return this.request("/api/guidelines", { method: "POST", body: JSON.stringify(data) });
  }
  updateGuideline(id: string, data: UpdateGuideline): Promise<Guideline> {
    return this.request(`/api/guidelines/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }
  deleteGuideline(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/guidelines/${id}`, { method: "DELETE" });
  }
  listEvals(): Promise<GuidelineEvalCase[]> {
    return this.request("/api/evals");
  }
  createEval(data: CreateGuidelineEvalCase): Promise<GuidelineEvalCase> {
    return this.request("/api/evals", { method: "POST", body: JSON.stringify(data) });
  }
  deleteEval(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/evals/${id}`, { method: "DELETE" });
  }
  runEvals(): Promise<{
    total: number;
    passed: number;
    failed: number;
    results: GuidelineEvalResult[];
  }> {
    return this.request("/api/evals/run", { method: "POST" });
  }

  // Templates & Dispatches
  listTemplates(): Promise<Template[]> {
    return this.request("/api/templates");
  }
  createTemplate(data: CreateTemplate): Promise<Template> {
    return this.request("/api/templates", { method: "POST", body: JSON.stringify(data) });
  }
  updateTemplate(id: string, data: UpdateTemplate): Promise<Template> {
    return this.request(`/api/templates/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }
  deleteTemplate(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/templates/${id}`, { method: "DELETE" });
  }
  previewTemplate(
    id: string,
    clientId: string,
    variables?: Record<string, string>,
  ): Promise<{ subject: string; body: string }> {
    return this.request(`/api/templates/${id}/preview`, {
      method: "POST",
      body: JSON.stringify({ clientId, variables }),
    });
  }
  dispatchTemplate(
    id: string,
    payload: {
      clientIds: string[];
      channels: Array<"email" | "whatsapp">;
      variables?: Record<string, string>;
    },
  ): Promise<TemplateDispatchLog[]> {
    return this.request(`/api/templates/${id}/dispatch`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }
  listDispatches(): Promise<TemplateDispatchLog[]> {
    return this.request("/api/dispatches");
  }
  checkColdWhatsAppContacts(clientIds: string[]): Promise<{ coldClientIds: string[] }> {
    return this.request("/api/templates/cold-check", {
      method: "POST",
      body: JSON.stringify({ clientIds }),
    });
  }

  // AI & Audit & Copilot
  testChat(message: string): Promise<{
    ok: boolean;
    decision: { action: string; confidence: number; replyText: string | null; reason: string };
    guardrailBlocked: boolean;
  }> {
    return this.request("/api/ai/chat", { method: "POST", body: JSON.stringify({ message }) });
  }
  testAI(payload?: {
    provider?: AppSettings["ai"]["provider"];
    model?: string;
    baseUrl?: string;
    apiKey?: string;
    cliTool?: CliToolId;
  }): Promise<{ ok: boolean; message: string }> {
    return this.request("/api/ai/test", { method: "POST", body: JSON.stringify(payload ?? {}) });
  }
  getCliToolsStatus(): Promise<{ tools: CliToolStatus[] }> {
    return this.request("/api/ai/cli-status");
  }
  getOllamaStatus(backgroundPoll = false): Promise<OllamaSystemStatus> {
    return this.request(
      "/api/ai/ollama/status",
      backgroundPoll ? { headers: { "X-Background-Poll": "1" } } : {},
    );
  }
  startOllamaInstall(forceOnLowRam = false): Promise<{
    started: boolean;
    alreadyRunning?: boolean;
    progress: OllamaInstallProgress;
  }> {
    return this.request("/api/ai/ollama/install", {
      method: "POST",
      body: JSON.stringify({ forceOnLowRam }),
    });
  }
  cancelOllamaInstall(): Promise<{ cancelled: boolean; progress: OllamaInstallProgress }> {
    return this.request("/api/ai/ollama/cancel", { method: "POST" });
  }

  // Legal Cases & Reminders
  listCases(params?: {
    search?: string;
    status?: LegalCaseStatus;
    clientId?: string;
  }): Promise<LegalCase[]> {
    const qs = new URLSearchParams();
    if (params?.search?.trim()) qs.set("search", params.search.trim());
    if (params?.status) qs.set("status", params.status);
    if (params?.clientId) qs.set("clientId", params.clientId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/api/cases${suffix}`);
  }
  createCase(data: CreateLegalCase): Promise<LegalCase> {
    return this.request("/api/cases", { method: "POST", body: JSON.stringify(data) });
  }
  updateCase(id: string, data: UpdateLegalCase): Promise<LegalCase> {
    return this.request(`/api/cases/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }
  deleteCase(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/cases/${id}`, { method: "DELETE" });
  }
  syncCaseDatajud(id: string): Promise<DatajudSyncResult> {
    return this.request(`/api/cases/${id}/sync-datajud`, { method: "POST" });
  }
  translateCaseMovement(
    id: string,
    payload: TranslateMovementRequest,
  ): Promise<TranslateMovementResponse> {
    return this.request(`/api/cases/${id}/translate-update`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }
  listCaseReminders(caseId: string): Promise<CaseReminder[]> {
    return this.request(`/api/cases/${caseId}/reminders`);
  }
  createCaseReminder(caseId: string, data: CreateCaseReminder): Promise<CaseReminder> {
    return this.request(`/api/cases/${caseId}/reminders`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }
  listUpcomingReminders(days = 14): Promise<CaseReminder[]> {
    return this.request(`/api/reminders/upcoming?days=${days}`);
  }
  updateCaseReminder(id: string, data: UpdateCaseReminder): Promise<CaseReminder> {
    return this.request(`/api/reminders/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }
  deleteCaseReminder(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/reminders/${id}`, { method: "DELETE" });
  }
  syncDatajudBatch(): Promise<DatajudBatchSyncResult> {
    return this.request("/api/cases/sync-datajud-batch", { method: "POST" });
  }

  // DJEN / Comunica PJe
  getDjenStatus(): Promise<DjenSyncStatus> {
    return this.request("/api/djen/status");
  }
  listDjenPublications(status?: DjenPublicationStatus): Promise<DjenPublication[]> {
    const qs = status ? `?status=${status}` : "";
    return this.request(`/api/djen/publications${qs}`);
  }
  syncDjen(payload?: DjenSyncRequest): Promise<DjenSyncResult> {
    return this.request("/api/djen/sync", { method: "POST", body: JSON.stringify(payload ?? {}) });
  }
  translateDjenPublication(
    id: string,
    payload?: { createCopilotDraft?: boolean; channel?: "email" | "whatsapp" },
  ): Promise<{ translatedText: string; draftId: string | null }> {
    return this.request(`/api/djen/publications/${id}/translate`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    });
  }

  // Documents & Local RAG
  listDocuments(params?: {
    caseId?: string;
    libraryOnly?: boolean;
    search?: string;
  }): Promise<CaseDocument[]> {
    const qs = new URLSearchParams();
    if (params?.caseId) qs.set("caseId", params.caseId);
    if (params?.libraryOnly) qs.set("libraryOnly", "true");
    if (params?.search?.trim()) qs.set("search", params.search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/api/documents${suffix}`);
  }
  createDocument(data: CreateCaseDocument): Promise<CaseDocument> {
    return this.request("/api/documents", { method: "POST", body: JSON.stringify(data) });
  }
  deleteDocument(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/documents/${id}`, { method: "DELETE" });
  }
  askDocuments(payload: AskDocumentsRequest): Promise<AskDocumentsResponse> {
    return this.request("/api/documents/ask", { method: "POST", body: JSON.stringify(payload) });
  }

  // CRM / Leads Kanban
  listLeads(params?: { stage?: LeadStage; search?: string }): Promise<Lead[]> {
    const qs = new URLSearchParams();
    if (params?.stage) qs.set("stage", params.stage);
    if (params?.search?.trim()) qs.set("search", params.search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/api/leads${suffix}`);
  }
  createLead(data: CreateLead): Promise<Lead> {
    return this.request("/api/leads", { method: "POST", body: JSON.stringify(data) });
  }
  updateLead(id: string, data: UpdateLead): Promise<Lead> {
    return this.request(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }
  deleteLead(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/leads/${id}`, { method: "DELETE" });
  }
  convertLead(id: string, data?: ConvertLeadRequest): Promise<ConvertLeadResponse> {
    return this.request(`/api/leads/${id}/convert`, {
      method: "POST",
      body: JSON.stringify(data ?? {}),
    });
  }
  listDrafts(status?: PendingDraft["status"]): Promise<PendingDraft[]> {
    const qs = status ? `?status=${status}` : "";
    return this.request(`/api/drafts${qs}`);
  }
  approveDraft(id: string, editedReply?: string): Promise<PendingDraft> {
    return this.request(`/api/drafts/${id}/approve`, {
      method: "POST",
      body: JSON.stringify(editedReply ? { editedReply } : {}),
    });
  }
  rejectDraft(id: string): Promise<PendingDraft> {
    return this.request(`/api/drafts/${id}/reject`, { method: "POST" });
  }
  listAudit(): Promise<AIAuditLog[]> {
    return this.request("/api/audit");
  }
  exportAuditCsv(): Promise<string> {
    return this.requestText("/api/audit/export-csv");
  }
  getAuditSummary(): Promise<AIAuditSummary> {
    return this.request("/api/audit/summary");
  }

  // Conversations
  listConversations(channel?: "email" | "whatsapp", search?: string): Promise<Conversation[]> {
    const params = new URLSearchParams();
    if (channel) params.set("channel", channel);
    if (search?.trim()) params.set("search", search.trim());
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.request(`/api/conversations${qs}`);
  }
  getConversationMessages(
    id: string,
    options?: { limit?: number; before?: string },
  ): Promise<Message[]> {
    const params = new URLSearchParams();
    if (options?.limit) params.set("limit", String(options.limit));
    if (options?.before) params.set("before", options.before);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.request(`/api/conversations/${id}/messages${qs}`);
  }
  resumeConversation(id: string): Promise<Conversation> {
    return this.request(`/api/conversations/${id}/resume`, { method: "POST" });
  }
  replyConversation(id: string, body: string): Promise<Message> {
    return this.request(`/api/conversations/${id}/reply`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
  }

  // Channels
  startChannel(channel: "email" | "whatsapp"): Promise<ChannelState> {
    return this.request(`/api/channels/${channel}/start`, { method: "POST" });
  }
  stopChannel(channel: "email" | "whatsapp"): Promise<ChannelState> {
    return this.request(`/api/channels/${channel}/stop`, { method: "POST" });
  }
  logoutWhatsApp(): Promise<ChannelState> {
    return this.request("/api/channels/whatsapp/logout", { method: "POST" });
  }
  testEmail(payload?: Record<string, unknown>): Promise<{ ok: boolean; message: string }> {
    return this.request("/api/channels/email/test", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    });
  }

  getBaseUrl(): string {
    return this.auth.baseUrl;
  }

  getExtensionConfig(): Promise<{ clipEndpoint: string; token: string }> {
    return this.request("/api/extension/config");
  }

  rotateExtensionToken(): Promise<{ clipEndpoint: string; token: string }> {
    return this.request("/api/extension/token/rotate", { method: "POST" });
  }

  updateDjenPublicationStatus(
    id: string,
    status: "new" | "reviewed" | "drafted",
  ): Promise<DjenPublication> {
    return this.request(`/api/djen/publications/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  }

  // Settings, Backup & Retention
  getSettings(): Promise<AppSettings> {
    return this.request("/api/settings");
  }
  updateSettings(patch: UpdateSettings): Promise<AppSettings> {
    return this.request("/api/settings", { method: "PATCH", body: JSON.stringify(patch) });
  }
  exportBackup(
    password: string,
    includeSecrets = false,
    includeHistory = false,
  ): Promise<EncryptedBackupEnvelope> {
    return this.request("/api/backup/export", {
      method: "POST",
      body: JSON.stringify({ password, includeSecrets, includeHistory }),
    });
  }
  importBackup(
    password: string,
    envelope: EncryptedBackupEnvelope,
  ): Promise<{
    clients: number;
    guidelines: number;
    templates: number;
    evalCases: number;
    conversations?: number;
    messages?: number;
    cases?: number;
    documents?: number;
    leads?: number;
    djenPublications?: number;
  }> {
    return this.request("/api/backup/import", {
      method: "POST",
      body: JSON.stringify({ password, envelope }),
    });
  }
  runRetention(): Promise<RetentionRunResult> {
    return this.request("/api/retention/run", { method: "POST" });
  }
  getDiagnosticLogs(limit = 50): Promise<{ entries: DiagnosticLogEntry[] }> {
    return this.request(`/api/diagnostics/logs?limit=${limit}`);
  }
  getDiagnosticBundle(): Promise<Record<string, unknown>> {
    return this.request("/api/diagnostics/bundle");
  }
  reportClientError(report: ClientErrorReport): Promise<{ recorded: boolean }> {
    return this.request("/api/diagnostics/client-error", {
      method: "POST",
      body: JSON.stringify(report),
    });
  }
  sendTelemetryTest(): Promise<{ ok: boolean; message: string }> {
    return this.request("/api/diagnostics/telemetry-test", { method: "POST" });
  }
  logout(): Promise<{ loggedOut: boolean }> {
    return this.request("/api/auth/logout", { method: "POST" });
  }
  listUsers(): Promise<TeamUser[]> {
    return this.request("/api/users");
  }
  createUser(input: CreateTeamUser): Promise<TeamUser> {
    return this.request("/api/users", { method: "POST", body: JSON.stringify(input) });
  }
  updateUser(id: string, patch: UpdateTeamUser): Promise<TeamUser> {
    return this.request(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
  }
  deleteUser(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/users/${id}`, { method: "DELETE" });
  }
  revokeUserSessions(
    id: string,
  ): Promise<{ revokedSessions: number; disconnectedSockets: number }> {
    return this.request(`/api/users/${id}/revoke-sessions`, { method: "POST" });
  }
  getNetworkStatus(): Promise<NetworkStatus> {
    return this.request("/api/network/status");
  }
  editDraft(id: string, editedReply: string): Promise<PendingDraft> {
    return this.request(`/api/drafts/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ editedReply }),
    });
  }

  // --- v2.4 Contracts, Intake Playbooks & Client File Vault ---

  listContracts(): Promise<ContractTemplate[]> {
    return this.request("/api/contracts");
  }
  createContract(input: CreateContractTemplate): Promise<ContractTemplate> {
    return this.request("/api/contracts", { method: "POST", body: JSON.stringify(input) });
  }
  updateContract(id: string, patch: UpdateContractTemplate): Promise<ContractTemplate> {
    return this.request(`/api/contracts/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
  }
  deleteContract(id: string): Promise<{ ok: boolean }> {
    return this.request(`/api/contracts/${id}`, { method: "DELETE" });
  }

  listIntakePlaybooks(): Promise<IntakePlaybook[]> {
    return this.request("/api/intake/playbooks");
  }
  resetIntakePlaybooksDefaults(): Promise<IntakePlaybook[]> {
    return this.request("/api/intake/playbooks/reset-defaults", { method: "POST" });
  }
  createIntakePlaybook(input: CreateIntakePlaybook): Promise<IntakePlaybook> {
    return this.request("/api/intake/playbooks", { method: "POST", body: JSON.stringify(input) });
  }
  updateIntakePlaybook(id: string, patch: UpdateIntakePlaybook): Promise<IntakePlaybook> {
    return this.request(`/api/intake/playbooks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }
  deleteIntakePlaybook(id: string): Promise<{ ok: boolean }> {
    return this.request(`/api/intake/playbooks/${id}`, { method: "DELETE" });
  }

  updateLeadQualification(id: string, input: UpdateLeadQualificationRequest): Promise<Lead> {
    return this.request(`/api/leads/${id}/qualification`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }
  prepareContractProposal(
    leadId: string,
    input: PrepareContractProposalRequest,
  ): Promise<{ lead: Lead; contractFile: ClientFile; draft: PendingDraft }> {
    return this.request(`/api/leads/${leadId}/prepare-proposal`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }
  confirmSignedContract(
    leadId: string,
    input: ConfirmSignedContractRequest,
  ): Promise<{
    lead: Lead;
    clientId: string;
    caseId: string | null;
    signedFile: ClientFile | null;
  }> {
    return this.request(`/api/leads/${leadId}/confirm-signed`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  getOwnerFolder(ownerType: "client" | "lead", ownerId: string): Promise<ClientFolderSummary> {
    const seg = ownerType === "client" ? "clients" : "leads";
    return this.request(`/api/${seg}/${ownerId}/files`);
  }
  uploadOwnerFile(
    ownerType: "client" | "lead",
    ownerId: string,
    input: UploadClientFileRequest,
  ): Promise<ClientFile> {
    const seg = ownerType === "client" ? "clients" : "leads";
    return this.request(`/api/${seg}/${ownerId}/files`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }
  updateClientFile(id: string, patch: UpdateClientFileRequest): Promise<ClientFile> {
    return this.request(`/api/files/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
  }
  deleteClientFile(id: string): Promise<{ ok: boolean }> {
    return this.request(`/api/files/${id}`, { method: "DELETE" });
  }
  async downloadVaultFile(fileId: string, fallbackName: string): Promise<void> {
    const base = this.auth.baseUrl.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/files/${fileId}/download`, {
      headers: { Authorization: `Bearer ${this.auth.token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fallbackName;
    a.click();
    URL.revokeObjectURL(url);
  }
  async downloadContractOriginal(contractId: string, fallbackName: string): Promise<void> {
    const base = this.auth.baseUrl.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/contracts/${contractId}/download`, {
      headers: { Authorization: `Bearer ${this.auth.token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fallbackName;
    a.click();
    URL.revokeObjectURL(url);
  }

  addChecklistItem(
    ownerType: "client" | "lead",
    ownerId: string,
    input: CreateChecklistItemRequest,
  ): Promise<ClientChecklistItem> {
    const seg = ownerType === "client" ? "clients" : "leads";
    return this.request(`/api/${seg}/${ownerId}/checklist`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }
  updateChecklistItem(id: string, patch: UpdateChecklistItemRequest): Promise<ClientChecklistItem> {
    return this.request(`/api/checklist/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
  }
  deleteChecklistItem(id: string): Promise<{ ok: boolean }> {
    return this.request(`/api/checklist/${id}`, { method: "DELETE" });
  }
  requestPendingDocs(
    ownerType: "client" | "lead",
    ownerId: string,
    channel?: "whatsapp" | "email",
  ): Promise<{ draft: PendingDraft; pendingLabels: string[]; message: string }> {
    const seg = ownerType === "client" ? "clients" : "leads";
    return this.request(`/api/${seg}/${ownerId}/request-pending-docs`, {
      method: "POST",
      body: JSON.stringify(channel ? { channel } : {}),
    });
  }

  connectWs(
    onEvent: (event: WsEvent) => void,
    onConnectionChange?: (connected: boolean) => void,
    onSessionExpired?: () => void,
  ): () => void {
    const base = this.auth.baseUrl.replace(/\/+$/, "");
    const wsBase = base.startsWith("https://")
      ? base.replace(/^https:/, "wss:")
      : base.replace(/^http:/, "ws:");
    const wsUrl = `${wsBase}/ws`;
    let closed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      try {
        socket = new WebSocket(wsUrl, [`newrome-token.${this.auth.token}`]);
        socket.onopen = () => {
          onConnectionChange?.(true);
        };
        socket.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(String(ev.data)) as WsEvent;
            onEvent(parsed);
          } catch {
            // ignore malformed event
          }
        };
        socket.onclose = (ev) => {
          onConnectionChange?.(false);
          if (ev.code === 1008 && onSessionExpired) {
            closed = true;
            onSessionExpired();
            return;
          }
          if (!closed) {
            reconnectTimer = window.setTimeout(connect, 3000);
          }
        };
      } catch {
        onConnectionChange?.(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }
}
