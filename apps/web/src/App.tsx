import { APP_VERSION } from "@newrome/shared";

export function App() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6">
      <h1 className="text-3xl font-bold tracking-tight">NewRome v2</h1>
      <p className="mt-2 text-slate-400">Bootstrap pronto ({APP_VERSION})</p>
    </main>
  );
}
