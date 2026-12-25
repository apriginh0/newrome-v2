import { describe, expect, it } from "vitest";
import type { Guideline } from "@newrome/shared";
import { validateReply } from "./post-validator.js";

const GUIDELINES: Guideline[] = [
  {
    id: "g1",
    title: "Contato",
    question: "Como falar?",
    answer: "Acesse https://escritorio.com.br ou ligue (11) 3333-4444 ou contato@escritorio.com.br",
    category: null,
    enabled: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

describe("validateReply", () => {
  it("aprova resposta com contatos autorizados e bloqueia links/telefones/e-mails inventados", () => {
    expect(
      validateReply(
        "Você pode acessar https://escritorio.com.br ou ligar (11) 3333-4444.",
        GUIDELINES,
      ).valid,
    ).toBe(true);

    const badUrl = validateReply("Clique em https://golpe.example.com", GUIDELINES);
    expect(badUrl.valid).toBe(false);
    expect(badUrl.violations.some((v) => v.startsWith("unauthorized_url"))).toBe(true);

    const badPhone = validateReply("Ligue para (11) 99999-0000", GUIDELINES);
    expect(badPhone.valid).toBe(false);
    expect(badPhone.violations.some((v) => v.startsWith("unauthorized_phone"))).toBe(true);

    const badEmail = validateReply("Escreva para invasor@evil.com", GUIDELINES);
    expect(badEmail.valid).toBe(false);
    expect(badEmail.violations.some((v) => v.startsWith("unauthorized_email"))).toBe(true);
  });

  it("bloqueia marcadores internos e respostas acima do limite", () => {
    const marker = validateReply("Desculpe [IGNORAR]", GUIDELINES);
    expect(marker.valid).toBe(false);
    expect(marker.violations.some((v) => v.startsWith("forbidden_marker"))).toBe(true);

    const tooLong = validateReply("a".repeat(200), GUIDELINES, 100);
    expect(tooLong.valid).toBe(false);
    expect(tooLong.violations.some((v) => v.startsWith("reply_too_long"))).toBe(true);

    // Must block leaked PII mask placeholders so clients never receive literal "[CPF]" / "[PROCESSO_CNJ]"
    const leakedCpf = validateReply("Confirmamos seu cadastro para o [CPF].", GUIDELINES);
    expect(leakedCpf.valid).toBe(false);
    expect(leakedCpf.violations).toContain("leaked_pii_placeholder:[CPF]");

    const leakedCnj = validateReply("Acompanhando o processo [PROCESSO_CNJ].", GUIDELINES);
    expect(leakedCnj.valid).toBe(false);
    expect(leakedCnj.violations).toContain("leaked_pii_placeholder:[PROCESSO_CNJ]");
  });

  it("P1 #2: bloqueia domínios sem http, encurtadores, valores R$ e datas inventadas", () => {
    const bareDomain = validateReply("Acesse www.golpe.com.br para pagar.", GUIDELINES);
    expect(bareDomain.valid).toBe(false);
    expect(bareDomain.violations.some((v) => v.startsWith("unauthorized_domain"))).toBe(true);

    const shortener = validateReply("Clique em bit.ly/promocao-falsa agora.", GUIDELINES);
    expect(shortener.valid).toBe(false);
    expect(shortener.violations.some((v) => v.startsWith("unauthorized_domain"))).toBe(true);

    const inventedMoney = validateReply("O valor da consulta é R$ 350,00.", GUIDELINES);
    expect(inventedMoney.valid).toBe(false);
    expect(inventedMoney.violations.some((v) => v.startsWith("unauthorized_amount"))).toBe(true);

    const inventedDate = validateReply("Seu prazo vence em 31/12/2026.", GUIDELINES);
    expect(inventedDate.valid).toBe(false);
    expect(inventedDate.violations.some((v) => v.startsWith("unauthorized_date"))).toBe(true);
  });
});
