import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../../i18n";
import i18n from "../../i18n";
import { ToastProvider } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";
import { OllamaSetupCard } from "./OllamaSetupCard";

describe("OllamaSetupCard — Diagnóstico de Hardware, Docs e Calibragem 1-Clique", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("pt");
  });

  it("exibe aviso de segurança em PC de 8 GB e direciona para a documentação quando Ollama está ausente", async () => {
    const onSelectPreset = vi.fn();
    const mockApi = {
      getOllamaStatus: vi.fn().mockResolvedValue({
        totalRamGb: 8,
        freeRamGb: 3.1,
        minRamGb: 13.5,
        ramEligible: false,
        freeDiskGb: 45,
        minDiskGb: 8,
        diskEligible: true,
        ollamaRunning: false,
        ollamaVersion: null,
        baseModelName: "qwen3:8b",
        calibratedModelName: "newrome-juridico:8b",
        baseModelInstalled: false,
        calibratedModelInstalled: false,
        installedModels: [],
        platform: "win32",
        docsInstallUrl: "https://apriginh0.github.io/newrome-v2/#ia-local",
        installProgress: {
          phase: "idle",
          percent: 0,
          downloadedGb: 0,
          totalGb: 0,
          message: "",
          error: null,
          updatedAt: "2026-12-30T00:00:00Z",
        },
      }),
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <OllamaSetupCard api={mockApi} onSelectPreset={onSelectPreset} onActivatedModel={vi.fn()} />
      </ToastProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText(/Computador com 8 GB de RAM/i)).toBeInTheDocument(),
    );
    expect(
      screen.getByText(/Detectamos que você ainda não possui uma IA local/i),
    ).toBeInTheDocument();

    const docsLink = screen.getByRole("link", { name: /Abrir Guia de Instalação/i });
    expect(docsLink).toHaveAttribute("href", "https://apriginh0.github.io/newrome-v2/#ia-local");

    fireEvent.click(screen.getByText(/Usar minha Assinatura CLI/i));
    expect(onSelectPreset).toHaveBeenCalledWith(expect.objectContaining({ id: "cli-antigravity" }));
  });

  it("permite calibragem instantânea quando PC tem 16 GB e qwen3:8b já está no SSD", async () => {
    const startOllamaInstall = vi.fn().mockResolvedValue({
      started: true,
      progress: {
        phase: "calibrating",
        percent: 92,
        downloadedGb: 5.2,
        totalGb: 5.2,
        message: "Criando perfil...",
        error: null,
        updatedAt: "2026-12-30T00:00:00Z",
      },
    });
    const mockApi = {
      getOllamaStatus: vi.fn().mockResolvedValue({
        totalRamGb: 16,
        freeRamGb: 10.5,
        minRamGb: 13.5,
        ramEligible: true,
        freeDiskGb: 80,
        minDiskGb: 8,
        diskEligible: true,
        ollamaRunning: true,
        ollamaVersion: "0.9.0",
        baseModelName: "qwen3:8b",
        calibratedModelName: "newrome-juridico:8b",
        baseModelInstalled: true,
        calibratedModelInstalled: false,
        installedModels: ["qwen3:8b"],
        platform: "linux",
        docsInstallUrl: "https://apriginh0.github.io/newrome-v2/#ia-local",
        installProgress: {
          phase: "idle",
          percent: 0,
          downloadedGb: 0,
          totalGb: 0,
          message: "",
          error: null,
          updatedAt: "2026-12-30T00:00:00Z",
        },
      }),
      startOllamaInstall,
      cancelOllamaInstall: vi.fn(),
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <OllamaSetupCard api={mockApi} onSelectPreset={vi.fn()} onActivatedModel={vi.fn()} />
      </ToastProvider>,
    );

    const btn = await screen.findByText(/Calibrar IA Jurídica Agora/i);
    fireEvent.click(btn);
    await waitFor(() => expect(startOllamaInstall).toHaveBeenCalledWith(false));
  });
});
