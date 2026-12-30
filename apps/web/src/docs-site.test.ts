import { describe, expect, it } from "vitest";
import appScript from "../../../docs-site/app.js?raw";
import introScript from "../../../docs-site/data/sections-intro.js?raw";
import modulesScript from "../../../docs-site/data/sections-modules.js?raw";
import teamSecurityScript from "../../../docs-site/data/sections-team-security.js?raw";
import indexHtml from "../../../docs-site/index.html?raw";

describe("Portal Web de Documentação (docs-site/)", () => {
  it("renderiza os 11 capítulos e FAQs, filtra por busca/perfil e alterna tema claro/escuro", () => {
    const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(indexHtml);
    expect(bodyMatch?.[1]).toBeTruthy();

    // Strip script tags from body markup and evaluate the modular scripts in order
    document.body.innerHTML = (bodyMatch?.[1] ?? "").replace(/<script[\s\S]*?<\/script>/gi, "");

    delete (window as unknown as Record<string, unknown>)["NEWROME_DOCS_SECTIONS"];
    delete (window as unknown as Record<string, unknown>)["NEWROME_DOCS_FAQS"];

    for (const code of [introScript, modulesScript, teamSecurityScript, appScript]) {
      new Function(code)();
    }

    // 11 dynamic chapters (including #ia-local) + 1 FAQ chapter = 12 ToC items
    const tocItems = document.querySelectorAll("#toc-list li");
    expect(tocItems.length).toBe(12);
    expect(document.getElementById("ia-local")).not.toBeNull();

    const faqItems = document.querySelectorAll(".faq-item");
    expect(faqItems.length).toBeGreaterThanOrEqual(10);

    // Search filter ("Senha de App") finds E-mail chapter + Gmail FAQ and opens matching FAQ
    const searchInput = document.getElementById("doc-search") as HTMLInputElement;
    searchInput.value = "Senha de App";
    searchInput.dispatchEvent(new Event("input"));

    const visibleSections = Array.from(
      document.querySelectorAll<HTMLElement>("#sections-container .doc-section"),
    ).filter((el) => !el.hidden);
    expect(visibleSections.length).toBeGreaterThanOrEqual(1);
    expect(document.getElementById("search-status")?.hidden).toBe(false);

    // Clear filter restores all 10 chapters
    (document.getElementById("clear-search-btn") as HTMLButtonElement).click();
    const restored = Array.from(
      document.querySelectorAll<HTMLElement>("#sections-container .doc-section"),
    ).filter((el) => !el.hidden);
    expect(restored.length).toBe(11);

    // Role filter ("team") hides Admin-only chapter ("uso-seguro") and keeps Team chapter ("equipe-rede")
    const teamBtn = document.querySelector<HTMLButtonElement>('.role-pill[data-role="team"]');
    teamBtn?.click();
    expect(document.getElementById("equipe-rede")?.hidden).toBe(false);
    expect(document.getElementById("uso-seguro")?.hidden).toBe(true);

    // Theme toggle switches data-theme attribute
    const initialTheme = document.documentElement.getAttribute("data-theme");
    (document.getElementById("theme-toggle") as HTMLButtonElement).click();
    const nextTheme = document.documentElement.getAttribute("data-theme");
    expect(nextTheme).not.toBe(initialTheme);
  });
});
