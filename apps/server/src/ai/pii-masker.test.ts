import { describe, expect, it } from "vitest";
import { isValidCnpj, isValidCpfDigits, maskPii } from "./pii-masker.js";

describe("maskPii", () => {
  it("mascara CPF, CNPJ, número de processo CNJ, e-mail e telefone", () => {
    const input =
      "Cliente CPF 123.456.789-01, empresa 12.345.678/0001-99, processo 0001234-56.2025.8.26.0100, fone (11) 98765-4321, email joao@exemplo.com";
    const result = maskPii(input);

    expect(result.maskedText).toContain("[CPF]");
    expect(result.maskedText).toContain("[CNPJ]");
    expect(result.maskedText).toContain("[PROCESSO_CNJ]");
    expect(result.maskedText).toContain("[TELEFONE]");
    expect(result.maskedText).toContain("[EMAIL]");
    expect(result.maskedText).not.toContain("123.456.789-01");
    expect(result.maskedText).not.toContain("0001234-56.2025.8.26.0100");
    expect(result.replacementsCount).toBe(5);
    expect(result.kinds.sort()).toEqual(["cnj", "cnpj", "cpf", "email", "phone"]);
  });

  it("mascara CPF sem pontuação válido pelo dígito verificador sem alterar IDs aleatórios", () => {
    // 52998224725 é matematicamente um CPF válido (usado como vetor de teste)
    expect(isValidCpfDigits("52998224725")).toBe(true);
    expect(isValidCpfDigits("11111111111")).toBe(false);
    expect(isValidCpfDigits("52998224720")).toBe(false);

    const res = maskPii("Meu CPF é 52998224725 e meu protocolo é 52998224720.");
    expect(res.maskedText).toBe("Meu CPF é [CPF] e meu protocolo é 52998224720.");
    expect(res.kinds).toContain("cpf");
  });

  it("P1 #1: mascara CNJ 20 dígitos corridos, CPF com espaços e telefones sem pontuação", () => {
    const res = maskPii(
      "Processo 00012345620258260100, CPF 123 456 789 01, celular 11988887777 e outro 988887777.",
    );
    expect(res.maskedText).not.toContain("00012345620258260100");
    expect(res.maskedText).not.toContain("123 456 789 01");
    expect(res.maskedText).not.toContain("11988887777");
    expect(res.maskedText).not.toContain("988887777");
    expect(res.maskedText).toContain("[PROCESSO_CNJ]");
    expect(res.maskedText).toContain("[CPF]");
    expect(res.maskedText).toContain("[TELEFONE]");
  });

  it("mascara CNPJ alfanumérico (Receita Federal 2026+) formatado e compacto com dígito verificador", () => {
    // Vetores oficiais de validação (clássico + alfanumérico RFB IN 2.229/2024)
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("12.ABC.345/01DE-35")).toBe(true);
    expect(isValidCnpj("12ABC34501DE35")).toBe(true);
    expect(isValidCnpj("12.ABC.345/01DE-99")).toBe(false);
    expect(isValidCnpj("00000000000000")).toBe(false);

    const res = maskPii(
      "Empresas 00.000.000/E08G-12, 12.ABC.345/01DE-35 e compacta 12ABC34501DE35, mas não código INV12345678999.",
    );
    expect(res.maskedText).not.toContain("00.000.000/E08G-12");
    expect(res.maskedText).not.toContain("12.ABC.345/01DE-35");
    expect(res.maskedText).not.toContain("12ABC34501DE35");
    expect(res.maskedText).toContain("INV12345678999");
    expect(res.kinds).toContain("cnpj");
  });
});
