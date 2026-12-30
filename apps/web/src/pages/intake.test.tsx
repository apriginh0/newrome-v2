import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import i18n from "../i18n";
import { ClientFilesChecklistPanel } from "../components/ClientFilesChecklistPanel";
import { ToastProvider } from "../components/ToastProvider";
import { CrmPage } from "./CrmPage";
import type { ApiClient } from "../lib/api";

describe("v2.4 UI — Contratos, Roteiros de Triagem e Pasta/Checklist Extensível", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("pt");
  });

  it("permite adicionar documento específico como pendente e marcar entrega em mãos no checklist do cliente", async () => {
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
    const getOwnerFolder = vi.fn().mockResolvedValue({
      ownerType: "client",
      ownerId: "cli-1",
      folderPath: "/data/client-files/client_cli-1",
      totalChecklist: 2,
      receivedChecklist: 1,
      pendingChecklist: 1,
      files: [],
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
      deleteClientFile: vi.fn(),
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
  });

  it("exibe abas Contratos do Escritório e Roteiros de Triagem dentro do Painel de Triagem", async () => {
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
        <CrmPage api={mockApi} />
      </ToastProvider>,
    );

    await waitFor(() => expect(screen.getByText("Contratos do Escritório")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Roteiros de Triagem"));
    await waitFor(() =>
      expect(screen.getByText("Direito Previdenciário (INSS)")).toBeInTheDocument(),
    );
    expect(screen.getByText("Me conte o que aconteceu?")).toBeInTheDocument();
  });
});
