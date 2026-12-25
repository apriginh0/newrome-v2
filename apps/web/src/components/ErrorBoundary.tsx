import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-200 bg-white p-6 text-center shadow-lg dark:border-red-900/60 dark:bg-slate-900">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Algo inesperado ocorreu na interface
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              O erro técnico foi registrado para diagnóstico (sem dados de clientes). Clique abaixo
              para recarregar a tela.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Recarregar
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
