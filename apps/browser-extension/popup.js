const CNJ_REGEX = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/;

const baseUrlEl = document.getElementById("baseUrl");
const tokenEl = document.getElementById("token");
const cnjEl = document.getElementById("cnj");
const movementEl = document.getElementById("movement");
const createDraftEl = document.getElementById("createDraft");
const sendBtn = document.getElementById("sendBtn");
const statusEl = document.getElementById("status");

let currentTabUrl = "";

async function init() {
  const saved = await chrome.storage.local.get(["newromeBaseUrl", "newromeToken"]);
  if (saved.newromeBaseUrl) baseUrlEl.value = saved.newromeBaseUrl;
  if (saved.newromeToken) tokenEl.value = saved.newromeToken;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  currentTabUrl = tab.url || "";

  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const selected = window.getSelection()?.toString()?.trim() || "";
        const body = document.body?.innerText?.trim() || "";
        return { selected, snippet: body.slice(0, 4000) };
      },
    });
    const text = res?.result?.selected || res?.result?.snippet || "";
    movementEl.value = text.slice(0, 4000);
    const match = CNJ_REGEX.exec(text) || CNJ_REGEX.exec(res?.result?.snippet || "");
    if (match?.[0]) {
      cnjEl.value = match[0];
    }
  } catch {
    statusEl.textContent = "Cole o texto do despacho manualmente nesta página.";
  }
}

sendBtn.addEventListener("click", async () => {
  const baseUrl = baseUrlEl.value.trim().replace(/\/+$/, "");
  const token = tokenEl.value.trim();
  const movementText = movementEl.value.trim();

  if (!token) {
    statusEl.textContent = "Informe o token Bearer do NewRome.";
    return;
  }
  if (!movementText) {
    statusEl.textContent = "Nenhum texto capturado para enviar.";
    return;
  }

  await chrome.storage.local.set({ newromeBaseUrl: baseUrl, newromeToken: token });
  sendBtn.disabled = true;
  statusEl.textContent = "Enviando para o NewRome...";

  try {
    const res = await fetch(`${baseUrl}/api/cases/clip`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        cnjNumber: cnjEl.value.trim() || undefined,
        sourceUrl: currentTabUrl || undefined,
        movementText,
        createCaseIfMissing: true,
        createCopilotDraft: createDraftEl.checked,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    statusEl.textContent = data.draftId
      ? "Enviado! Rascunho traduzido criado no Copiloto."
      : "Andamento salvo no caso com sucesso!";
  } catch (err) {
    statusEl.textContent = `Erro: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    sendBtn.disabled = false;
  }
});

void init();
