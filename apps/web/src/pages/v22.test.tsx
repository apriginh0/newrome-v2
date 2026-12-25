import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { ToastProvider } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { DjenSyncPanel } from "./cases/DjenSyncPanel";
import { CrmPage } from "./CrmPage";
import { DocumentsPage } from "./DocumentsPage";

describe("v2.2 Web UI — CRM Kanban, Documentos/RAG Local & Radar DJEN", () => {
  it("CrmPage renderiza funil Kanban e converte lead em cliente", async () => {
    const convertMock = vi.fn().mockResolvedValue({
      lead: { id: "lead-1", stage: "won", clientId: "cli-1" },
      clientId: "cli-1",
      caseId: "case-1",
    });

    const api = {
      listLeads: vi.fn().mockResolvedValue([
        {
          id: "lead-1",
          name: "Roberto Interessado",
          phone: "5511999990000",
          email: "roberto@example.com",
          source: "whatsapp",
          area: "Trabalhista",
          stage: "proposal",
          urgency: "high",
          estimatedValueBrl: 3500,
          notes: "Demissão sem justa causa",
          conversationId: null,
          clientId: null,
          createdAt: "2026-12-20T10:00:00Z",
          updatedAt: "2026-12-20T10:00:00Z",
        },
      ]),
      convertLead: convertMock,
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <CrmPage api={api} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Roberto Interessado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Converter em Cliente/i }));

    await waitFor(() => {
      expect(convertMock).toHaveBeenCalledWith("lead-1", { createInitialCase: true });
    });
  });

  it("DocumentsPage consulta RAG local e exibe resposta com fontes citadas e aviso de IA", async () => {
    const askMock = vi.fn().mockResolvedValue({
      answer: "Conforme o [DOC 1], a multa rescisória é de 10%.",
      sources: [
        {
          documentId: "doc-1",
          title: "Contrato Padrão",
          filename: "contrato.pdf",
          snippet: "Cláusula 4: multa de 10%.",
        },
      ],
    });

    const api = {
      listDocuments: vi.fn().mockResolvedValue([
        {
          id: "doc-1",
          caseId: null,
          caseTitle: null,
          clientId: null,
          title: "Contrato Padrão",
          filename: "contrato.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1024,
          tags: ["honorarios"],
          createdAt: "2026-12-20T10:00:00Z",
          updatedAt: "2026-12-20T10:00:00Z",
        },
      ]),
      listCases: vi.fn().mockResolvedValue([]),
      askDocuments: askMock,
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <DocumentsPage api={api} />
      </ToastProvider>,
    );

    expect(await screen.findByText("Contrato Padrão")).toBeInTheDocument();
    expect(screen.getByText(/Conteúdo sugerido por IA/i)).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Qual a cláusula de multa/i);
    fireEvent.change(input, { target: { value: "Qual a multa rescisória?" } });
    fireEvent.click(screen.getByRole("button", { name: /Perguntar/i }));

    expect(
      await screen.findByText(/Conforme o \[DOC 1\], a multa rescisória é de 10%\./i),
    ).toBeInTheDocument();
    expect(screen.getByText(/\[DOC 1\] Contrato Padrão/i)).toBeInTheDocument();
  });

  it("DjenSyncPanel sincroniza publicações por OAB e traduz para o Copiloto", async () => {
    const syncMock = vi.fn().mockResolvedValue({
      ok: true,
      fetched: 1,
      inserted: 1,
      linkedToCases: 1,
      message: "1 nova publicação importada.",
    });
    const translateMock = vi.fn().mockResolvedValue({
      translatedText: "Olá! Houve publicação no seu processo.",
      draftId: "draft-99",
    });

    const api = {
      listDjenPublications: vi.fn().mockResolvedValue([
        {
          id: "pub-1",
          externalId: "ext-1",
          cnjNumber: "0001234-56.2025.8.26.0100",
          caseId: "case-1",
          caseTitle: "Ação Cível",
          court: "TJSP",
          publicationDate: "2026-12-24",
          summary: "[Intimação] Manifestar em 15 dias.",
          rawText: "Manifestar em 15 dias.",
          oabNumber: "123456",
          oabState: "SP",
          status: "new",
          createdAt: "2026-12-24T09:00:00Z",
        },
      ]),
      syncDjen: syncMock,
      translateDjenPublication: translateMock,
    } as unknown as ApiClient;

    const onDraftCreated = vi.fn();
    render(
      <ToastProvider>
        <DjenSyncPanel api={api} onChanged={() => {}} onDraftCreated={onDraftCreated} />
      </ToastProvider>,
    );

    expect(await screen.findByText(/Manifestar em 15 dias/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Consultar DJEN/i }));
    await waitFor(() => expect(syncMock).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /Traduzir → Copiloto/i }));
    await waitFor(() => {
      expect(translateMock).toHaveBeenCalledWith("pub-1", {
        createCopilotDraft: true,
        channel: "whatsapp",
      });
      expect(onDraftCreated).toHaveBeenCalled();
    });
  });
});
