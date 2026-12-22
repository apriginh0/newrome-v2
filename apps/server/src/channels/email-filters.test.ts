import { describe, expect, it } from "vitest";
import {
  extractEmailAddress,
  extractPlainBody,
  isContactAllowed,
  shouldIgnoreAutomatedEmail,
} from "./email-filters.js";

describe("email-filters", () => {
  it("extrai estritamente o endereço real e impede spoofing por display name", () => {
    expect(extractEmailAddress('"dono@escritorio.com" <ataque@evil.com>')).toBe("ataque@evil.com");
    expect(extractEmailAddress("Cliente Teste <cliente@empresa.com>")).toBe("cliente@empresa.com");
    expect(extractEmailAddress("simples@dominio.com")).toBe("simples@dominio.com");
    expect(extractEmailAddress("invalido")).toBeNull();
  });

  it("bloqueia newsletters, auto-replies e remetentes noreply", () => {
    expect(shouldIgnoreAutomatedEmail({}, "no-reply@banco.com").ignore).toBe(true);
    expect(shouldIgnoreAutomatedEmail({ "auto-submitted": "auto-replied" }, "a@b.com").ignore).toBe(
      true,
    );
    expect(shouldIgnoreAutomatedEmail({ precedence: "bulk" }, "news@site.com").ignore).toBe(true);
    expect(
      shouldIgnoreAutomatedEmail({ "list-unsubscribe": "<https://x/unsub>" }, "promo@site.com")
        .ignore,
    ).toBe(true);
    expect(shouldIgnoreAutomatedEmail({}, "cliente@real.com").ignore).toBe(false);
  });

  it("converte HTML para texto puro quando text estiver ausente e aplica filtro de contatos", () => {
    expect(extractPlainBody({ text: "", html: "<p>Olá <b>mundo</b>!</p>" })).toContain(
      "Olá mundo!",
    );
    expect(isContactAllowed("a@b.com", "registered_only", [], false)).toBe(false);
    expect(isContactAllowed("a@b.com", "registered_only", [], true)).toBe(true);
    expect(isContactAllowed("a@b.com", "all", ["a@b.com"], true)).toBe(false);
    expect(isContactAllowed("a@b.com", "blocklist", ["x@y.com"], false)).toBe(true);
  });

  it("remove cadeias de e-mail citado mantendo apenas a nova resposta do cliente", () => {
    const ptThread = [
      "Sim, pode agendar para quinta-feira às 15h!",
      "",
      "Em seg., 22 de dez. de 2026 às 10:00, Escritório <contato@ex.com> escreveu:",
      "> Podemos agendar para quinta?",
      "> Atenciosamente, Equipe.",
    ].join("\n");
    expect(extractPlainBody({ text: ptThread })).toBe(
      "Sim, pode agendar para quinta-feira às 15h!",
    );

    const enThread = [
      "Thanks, received the PDF.",
      "",
      "On Mon, Dec 22, 2026 at 10:00 AM Office <office@ex.com> wrote:",
      "> Please see attached.",
    ].join("\n");
    expect(extractPlainBody({ text: enThread })).toBe("Thanks, received the PDF.");

    // Pure quoted message without new text should NOT be emptied
    const quoteOnly = "> Apenas texto citado";
    expect(extractPlainBody({ text: quoteOnly })).toBe("> Apenas texto citado");
  });
});
