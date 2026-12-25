import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { ClientService } from "./client-service.js";
import {
  exportClientsCsv,
  exportGuidelinesCsv,
  importClientsCsv,
  importGuidelinesCsv,
} from "./csv-service.js";
import { GuidelineService } from "./guideline-service.js";
import { resolvePlanCapabilities } from "./plan-capabilities.js";

describe("CSV Import/Export & PlanCapabilities", () => {
  it("importa e exporta clientes via CSV (inclusive com ponto-e-vírgula do Excel BR)", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const clients = new ClientService(db, () => "BR");

    const brCsv = [
      "\uFEFFNome;E-mail;WhatsApp;Observações",
      'Ana Silva;ana@ex.com;(11) 98888-7777;"Cliente VIP, contrato 2026"',
      "João Inválido;joao@ex.com;12345;Telefone inválido",
      "Ana Duplicada;ana@ex.com;;E-mail duplicado",
    ].join("\r\n");

    const res = importClientsCsv(brCsv, clients);
    expect(res.imported).toBe(1);
    expect(res.skipped).toBe(2);
    expect(res.errors).toHaveLength(2);

    const exported = exportClientsCsv(clients.list());
    expect(exported).toContain("Ana Silva");
    // P1 #14: Phone starting with '+' is formula-neutralized with leading quote for Excel safety
    expect(exported).toContain("'+5511988887777");
    expect(exported).toContain('"Cliente VIP, contrato 2026"');

    // Re-importing formula-neutralized CSV restores '+55...' phone cleanly & neutralizes '=CMD'
    clients.create({ name: "=HYPERLINK(evil)", notes: "@SUM(1+1)" });
    const formulaExport = exportClientsCsv(clients.list());
    expect(formulaExport).toContain("'=HYPERLINK(evil)");
    expect(formulaExport).toContain("'@SUM(1+1)");

    const db2 = new NodeSqliteDriver(":memory:");
    runMigrations(db2);
    const clients2 = new ClientService(db2, () => "BR");
    const reimport = importClientsCsv(exported, clients2);
    expect(reimport.imported).toBe(1);
    expect(clients2.list()[0]?.whatsapp).toBe("5511988887777");
    db2.close();
    db.close();
  });

  it("importa e exporta orientações via CSV com acentuação e rebuild FTS", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    const guidelines = new GuidelineService(db);

    const csv = [
      "titulo,pergunta,resposta,categoria,ativo",
      '"Horário","Qual o horário?","Das 9h às 18h.","Atendimento",1',
      '"Inativa","Pergunta antiga?","Resposta antiga.","Arquivo",0',
    ].join("\n");

    const res = importGuidelinesCsv(csv, guidelines);
    expect(res.imported).toBe(2);
    expect(res.skipped).toBe(0);

    const all = guidelines.list();
    expect(all).toHaveLength(2);
    expect(all[1]?.enabled).toBe(false);

    const exported = exportGuidelinesCsv(all);
    expect(exported).toContain("Horário");
    db.close();
  });

  it("resolvePlanCapabilities libera tudo em self_hosted e define limites limpos em free/pro", () => {
    const selfHosted = resolvePlanCapabilities("self_hosted");
    expect(selfHosted.allowAutonomousModes).toBe(true);
    expect(selfHosted.maxClients).toBeNull();

    const free = resolvePlanCapabilities("free");
    expect(free.allowAutonomousModes).toBe(false);
    expect(free.maxClients).toBe(50);

    const pro = resolvePlanCapabilities("pro");
    expect(pro.allowBatchDispatch).toBe(true);
    expect(pro.maxGuidelines).toBeNull();
  });
});
