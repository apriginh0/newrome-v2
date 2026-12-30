import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import i18n from "../i18n";
import { ClientFilesChecklistPanel } from "../components/ClientFilesChecklistPanel";
import { ToastProvider } from "../components/ToastProvider";
import { CrmPage } from "./CrmPage";
import type { ApiClient } from "../lib/api";

describe("v2.4 UI — Contratos, Roteiros de Triagem, Anti-Vazamento de Lead e RBAC", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("pt");
  });

  it("permite adicionar documento pendente, marcar em mãos e exige ConfirmModal antes de excluir arquivo", async () => {
    const addChecklistItem = vi.fn().mockResolvedValue({
      id: "chk-custom",
      clientId: "cli-1",
      leadId: null,
      label: "Laudo Médico com CID",
      status: "pending",
      isEssential: false,
      fileId: null,
      receivedOrigin: null,
      receivedAt: null,
      notes: null,
      createdAt: "2026-12-29T10:00:00Z",
      updatedAt: "2026-12-29T10:00:00Z",
    });
    const updateChecklistItem = vi.fn().mockResolvedValue({});
    const deleteClientFile = vi.fn().mockResolvedValue({ ok: true });
    const getOwnerFolder = vi.fn().mockResolvedValue({
      ownerType: "client",
      ownerId: "cli-1",
      folderPath: "/data/client-files/client_cli-1",
      totalChecklist: 2,
      receivedChecklist: 1,
      pendingChecklist: 1,
      files: [
        {
          id: "file-1",
          clientId: "cli-1",
          leadId: null,
          conversationId: null,
          checklistItemId: null,
          category: "Documento Recebido",
          filename: "comprovante.pdf",
          mimeType: "application/pdf",
          sizeBytes: 2048,
          origin: "whatsapp",
          status: "received",
          notes: null,
          createdAt: "2026-12-29T10:00:00Z",
        },
      ],
      checklist: [
        {
          id: "chk-1",
          clientId: "cli-1",
          leadId: null,
          label: "Contrato Assinado",
          status: "received",
          isEssential: true,
          fileId: null,
          receivedOrigin: "whatsapp",
          receivedAt: "2026-12-29T10:00:00Z",
          notes: null,
          createdAt: "2026-12-29T10:00:00Z",
          updatedAt: "2026-12-29T10:00:00Z",
        },
        {
          id: "chk-2",
          clientId: "cli-1",
          leadId: null,
          label: "RG / CNH",
          status: "pending",
          isEssential: true,
          fileId: null,
          receivedOrigin: null,
          receivedAt: null,
          notes: null,
          createdAt: "2026-12-29T10:00:00Z",
          updatedAt: "2026-12-29T10:00:00Z",
        },
      ],
    });

    const mockApi = {
      getOwnerFolder,
      addChecklistItem,
      updateChecklistItem,
      deleteChecklistItem: vi.fn(),
      uploadOwnerFile: vi.fn(),
      deleteClientFile,
      downloadVaultFile: vi.fn(),
      requestPendingDocs: vi.fn(),
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <ClientFilesChecklistPanel
          api={mockApi}
          ownerType="client"
          ownerId="cli-1"
          ownerName="Maria José"
        />
      </ToastProvider>,
    );

    await waitFor(() => expect(screen.getByText("Contrato Assinado")).toBeInTheDocument());
    expect(screen.getByText("RG / CNH")).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Adicionar documento específico/i);
    fireEvent.change(input, { target: { value: "Laudo Médico com CID" } });
    fireEvent.click(screen.getByText("Adicionar pendente"));

    await waitFor(() =>
      expect(addChecklistItem).toHaveBeenCalledWith("client", "cli-1", {
        label: "Laudo Médico com CID",
        isEssential: false,
      }),
    );

    fireEvent.click(screen.getByText("Em mãos"));
    await waitFor(() =>
      expect(updateChecklistItem).toHaveBeenCalledWith("chk-2", {
        status: "in_person",
        receivedOrigin: "in_person",
      }),
    );

    // P1.5: Clicking delete opens ConfirmModal first without calling deleteClientFile immediately
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(deleteClientFile).not.toHaveBeenCalled();
    expect(screen.getByText("Remover arquivo da pasta")).toBeInTheDocument();

    const confirmButtons = screen.getAllByRole("button", { name: "Excluir" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() => expect(deleteClientFile).toHaveBeenCalledWith("file-1"));
  });

  it("P1.1 & P2.2: limpa CPF/qualificação ao alternar entre leads e pré-seleciona Possível Contrato Assinado", async () => {
    const confirmSignedContract = vi.fn().mockResolvedValue({});
    const mockApi = {
      listLeads: vi.fn().mockResolvedValue([
        {
          id: "lead-maria",
          name: "Maria Silva",
          phone: "5587999991111",
          email: null,
          area: "Previdenciário",
          stage: "triage",
          source: "whatsapp",
          urgency: "medium",
          estimatedValueBrl: null,
          notes: null,
          clientId: null,
          conversationId: null,
          playbookId: null,
          contractTemplateId: null,
          qualificationJson: JSON.stringify({
            fullName: "Maria José da Silva",
            cpf: "111.222.333-44",
          }),
          signatureMethod: null,
          signedAt: null,
          createdAt: "2026-12-30T10:00:00Z",
          updatedAt: "2026-12-30T10:00:00Z",
        },
        {
          id: "lead-joao",
          name: "João Souza",
          phone: "5587999992222",
          email: null,
          area: "Trabalhista",
          stage: "proposal",
          source: "whatsapp",
          urgency: "high",
          estimatedValueBrl: null,
          notes: null,
          clientId: null,
          conversationId: null,
          playbookId: null,
          contractTemplateId: null,
          qualificationJson: null,
          signatureMethod: null,
          signedAt: null,
          createdAt: "2026-12-30T10:05:00Z",
          updatedAt: "2026-12-30T10:05:00Z",
        },
      ]),
      listContracts: vi.fn().mockResolvedValue([]),
      listIntakePlaybooks: vi.fn().mockResolvedValue([]),
      getOwnerFolder: vi.fn().mockImplementation(async (_type: string, ownerId: string) => ({
        ownerType: "lead",
        ownerId,
        folderPath: `/data/client-files/lead_${ownerId}`,
        totalChecklist: 1,
        receivedChecklist: 0,
        pendingChecklist: 1,
        files:
          ownerId === "lead-joao"
            ? [
                {
                  id: "signed-photo-1",
                  clientId: null,
                  leadId: "lead-joao",
                  conversationId: null,
                  checklistItemId: null,
                  category: "Possível Contrato Assinado",
                  filename: "contrato-assinado-joao.jpg",
                  mimeType: "image/jpeg",
                  sizeBytes: 54000,
                  origin: "whatsapp",
                  status: "received",
                  notes: null,
                  createdAt: "2026-12-30T10:06:00Z",
                },
              ]
            : [],
        checklist: [],
      })),
      confirmSignedContract,
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <CrmPage api={mockApi} />
      </ToastProvider>,
    );

    const contractBtns = await screen.findAllByRole("button", { name: /Contrato & Pasta/i });
    expect(contractBtns.length).toBe(2);

    // 1. Open Maria's drawer -> Maria's CPF is loaded
    fireEvent.click(contractBtns[0]!);
    await waitFor(() =>
      expect((screen.getByPlaceholderText("CPF") as HTMLInputElement).value).toBe("111.222.333-44"),
    );

    // 2. Switch directly to João's drawer -> Maria's CPF MUST NOT leak into João's form!
    fireEvent.click(contractBtns[1]!);
    await waitFor(() =>
      expect(screen.getByText(/Contrato e Pasta — João Souza/i)).toBeInTheDocument(),
    );
    expect((screen.getByPlaceholderText("CPF") as HTMLInputElement).value).toBe("");
    expect(
      (screen.getByPlaceholderText("Nome completo do titular") as HTMLInputElement).value,
    ).toBe("João Souza");

    // 3. P2.2: "Possível Contrato Assinado" file is auto-selected and passed as fileId on Confirm Signed!
    await waitFor(() =>
      expect(screen.getByLabelText("Vincular arquivo assinado da pasta")).toHaveValue(
        "signed-photo-1",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /Confirmar Assinado e Fechar/i }));
    await waitFor(() =>
      expect(confirmSignedContract).toHaveBeenCalledWith(
        "lead-joao",
        expect.objectContaining({
          signatureMethod: "whatsapp_photo",
          fileId: "signed-photo-1",
          createInitialCase: true,
        }),
      ),
    );
  });

  it("P1.5: oculta controles de escrita/exclusão para usuário Nível 1 nas abas Contratos e Roteiros", async () => {
    const mockApi = {
      listLeads: vi.fn().mockResolvedValue([]),
      listContracts: vi.fn().mockResolvedValue([]),
      listIntakePlaybooks: vi.fn().mockResolvedValue([
        {
          id: "pb-1",
          slug: "previdenciario-inss",
          name: "Direito Previdenciário (INSS)",
          area: "Previdenciário",
          description: "Triagem INSS",
          contractTemplateId: null,
          triggerKeywords: ["inss"],
          questions: [
            {
              id: "q1",
              phase: "opening",
              prompt: "Me conte o que aconteceu?",
              enabled: true,
              isCustom: false,
              order: 1,
            },
          ],
          essentialChecklist: ["Contrato Assinado"],
          enabled: true,
          isSystemDefault: true,
          createdAt: "2026-12-29T10:00:00Z",
          updatedAt: "2026-12-29T10:00:00Z",
        },
      ]),
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <CrmPage
          api={mockApi}
          currentUser={{
            id: "u1",
            username: "estagiaria",
            displayName: "Ana",
            roleLabel: "Estagiária",
            permissionLevel: "level_1",
            active: true,
            createdAt: "2026-12-30T00:00:00Z",
            updatedAt: "2026-12-30T00:00:00Z",
          }}
        />
      </ToastProvider>,
    );

    await waitFor(() => expect(screen.getByText("Contratos do Escritório")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Contratos do Escritório"));
    await waitFor(() => expect(screen.getByText(/Modo consulta:/i)).toBeInTheDocument());
    expect(screen.queryByText("Salvar Contrato")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Roteiros de Triagem"));
    await waitFor(() =>
      expect(screen.getByText("Direito Previdenciário (INSS)")).toBeInTheDocument(),
    );
    expect(screen.queryByText("Restaurar roteiros de fábrica")).not.toBeInTheDocument();
  });
});
