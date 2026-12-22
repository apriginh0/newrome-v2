import { describe, expect, it } from "vitest";
import { NodeSqliteDriver } from "../db/driver.js";
import { runMigrations } from "../db/migrations.js";
import { ClientService } from "./client-service.js";

describe("ClientService", () => {
  it("normaliza telefones usando DDI padrão configurável e aceita formato internacional", () => {
    const db = new NodeSqliteDriver(":memory:");
    runMigrations(db);
    let defaultCountry = "BR";
    const service = new ClientService(db, () => defaultCountry);

    const br = service.create({
      name: "Ana Brasil",
      email: "ANA@EXAMPLE.COM",
      whatsapp: "(11) 98765-4321",
    });
    expect(br.email).toBe("ana@example.com");
    expect(br.whatsapp).toBe("5511987654321");

    defaultCountry = "US";
    const us = service.create({
      name: "John US",
      whatsapp: "(415) 555-2671",
    });
    expect(us.whatsapp).toBe("14155552671");

    const intl = service.create({
      name: "Maria PT",
      whatsapp: "+351 912 345 678",
    });
    expect(intl.whatsapp).toBe("351912345678");

    expect(() => service.create({ name: "Invalido", whatsapp: "12345" })).toThrow();
    expect(service.list("john")).toHaveLength(1);
    expect(service.update(br.id, { notes: "Cliente VIP" })?.notes).toBe("Cliente VIP");
    expect(service.delete(us.id)).toBe(true);
    expect(service.getById(us.id)).toBeNull();
    db.close();
  });
});
