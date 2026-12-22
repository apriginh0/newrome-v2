import { describe, expect, it } from "vitest";
import { isValidCpfDigits, maskPii } from "./pii-masker.js";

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
});
