import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../../i18n";
import i18n from "../../i18n";
import { ToastProvider } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";
import { OllamaSetupCard } from "./OllamaSetupCard";

describe("OllamaSetupCard — Diagnóstico de Hardware, Guia Offline e Calibragem 1-Clique", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("pt");
  });

  it("P0.4: exibe aviso em PC de 8 GB e abre guia offline Windows/Linux sem link 404 quando Ollama está ausente", async () => {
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
        docsInstallUrl: "",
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

    const guideBtn = screen.getByRole("button", { name: /Abrir Guia de Instalação/i });
    fireEvent.click(guideBtn);

    expect(screen.getByText(/Windows 10 ou 11/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Baixar Ollama oficial para Windows/i }),
    ).toHaveAttribute("href", "https://ollama.com/download/windows");
    expect(
      screen.getByText(/curl -fsSL https:\/\/ollama\.com\/install\.sh \| sh/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Usar minha Assinatura CLI/i));
    expect(onSelectPreset).toHaveBeenCalledWith(expect.objectContaining({ id: "cli-antigravity" }));
  });

  it("P1.2: permite calibragem instantânea em PC de 16 GB e dispara onCalibrationSynced ao concluir", async () => {
    const onActivatedModel = vi.fn();
    const onCalibrationSynced = vi.fn();
    let callCount = 0;
    const getOllamaStatus = vi.fn().mockImplementation(async () => {
      callCount += 1;
      const isReady = callCount >= 2;
      return {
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
        calibratedModelInstalled: isReady,
        installedModels: isReady ? ["qwen3:8b", "newrome-juridico:8b"] : ["qwen3:8b"],
        platform: "linux",
        docsInstallUrl: "",
        installProgress: {
          phase: isReady ? "ready" : "idle",
          percent: isReady ? 100 : 0,
          downloadedGb: 5.2,
          totalGb: 5.2,
          message: isReady ? "Pronto!" : "",
          error: null,
          updatedAt: "2026-12-30T00:00:00Z",
        },
      };
    });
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
      getOllamaStatus,
      startOllamaInstall,
      cancelOllamaInstall: vi.fn(),
    } as unknown as ApiClient;

    render(
      <ToastProvider>
        <OllamaSetupCard
          api={mockApi}
          onSelectPreset={vi.fn()}
          onActivatedModel={onActivatedModel}
          onCalibrationSynced={onCalibrationSynced}
        />
      </ToastProvider>,
    );

    const btn = await screen.findByText(/Calibrar IA Jurídica Agora/i);
    fireEvent.click(btn);
    await waitFor(() => expect(startOllamaInstall).toHaveBeenCalledWith(false));
    await waitFor(() => expect(onActivatedModel).toHaveBeenCalledWith("newrome-juridico:8b"));
    expect(onCalibrationSynced).toHaveBeenCalledTimes(1);
  });
});
