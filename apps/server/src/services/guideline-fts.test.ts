import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { buildSafeFtsQuery, GuidelineService } from "./guideline-service.js";

describe("GuidelineService FTS5 scaling", () => {
  it("retorna todas as orientações ativas quando a base é pequena (<= 30)", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const service = new GuidelineService(db);

    for (let i = 1; i <= 5; i++) {
      service.create({
        title: `Regra ${i}`,
        question: `Pergunta ${i}`,
        answer: `Resposta ${i}`,
      });
    }
    service.create({
      title: "Desativada",
      question: "Não usar",
      answer: "Inativa",
      enabled: false,
    });

    const result = service.searchRelevant("qualquer coisa");
    expect(result).toHaveLength(5);
    db.close();
  });

  it("usa FTS5 BM25 com acentuação pt-BR em base com 60 orientações e sincroniza update/delete", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const service = new GuidelineService(db);

    for (let i = 1; i <= 58; i++) {
      service.create({
        title: `Procedimento padrão ${i}`,
        question: `Como funciona o protocolo interno número ${i}?`,
        answer: `Siga as instruções do manual operacional ${i}.`,
      });
    }

    const feeGuideline = service.create({
      title: "Honorários advocatícios",
      question: "Quais são os honorários e formas de pagamento?",
      answer: "Aceitamos PIX e parcelamento em até 3x sem juros.",
    });

    const addressGuideline = service.create({
      title: "Endereço do escritório",
      question: "Onde fica localizado o escritório?",
      answer: "Avenida Paulista, 1000, São Paulo.",
    });

    // Query without diacritics must match "Honorários" via unicode61 remove_diacritics 2
    const feeMatches = service.searchRelevant("Quero saber sobre honorarios e parcelamento", {
      limit: 10,
      directLimitThreshold: 30,
    });
    expect(feeMatches.length).toBeGreaterThan(0);
    expect(feeMatches.length).toBeLessThanOrEqual(10);
    expect(feeMatches[0]?.id).toBe(feeGuideline.id);

    // Update guideline text and verify FTS index reflects the change
    service.update(addressGuideline.id, {
      title: "Estacionamento conveniado",
      question: "Tem estacionamento no prédio?",
      answer: "Sim, convênio com o subsolo por 2 horas.",
    });
    const parkingMatches = service.searchRelevant("estacionamento convenio", {
      limit: 5,
      directLimitThreshold: 30,
    });
    expect(parkingMatches.some((g) => g.id === addressGuideline.id)).toBe(true);

    // Delete guideline and verify it disappears from FTS results
    service.delete(feeGuideline.id);
    const afterDelete = service.searchRelevant("honorarios parcelamento", {
      limit: 5,
      directLimitThreshold: 30,
    });
    expect(afterDelete.some((g) => g.id === feeGuideline.id)).toBe(false);

    db.close();
  });

  it("resiste a consultas com operadores/sintaxe FTS5 malformados sem lançar erro", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const service = new GuidelineService(db);

    for (let i = 1; i <= 35; i++) {
      service.create({
        title: `Item ${i}`,
        question: `Dúvida ${i}`,
        answer: `Resposta ${i}`,
      });
    }

    expect(buildSafeFtsQuery('*** !!! () "" --- :::')).toBeNull();
    expect(() =>
      service.searchRelevant('*** ((( OR NOT NEAR/3 title:foo "unclosed', {
        limit: 5,
        directLimitThreshold: 30,
      }),
    ).not.toThrow();

    const fallback = service.searchRelevant("??? !!! ***", {
      limit: 5,
      directLimitThreshold: 30,
    });
    expect(fallback).toHaveLength(5);
    db.close();
  });
});
