import { nanoid } from "nanoid";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import type { Client, CreateClient, UpdateClient } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

interface ClientRow {
  id: string;
  name: string;
  email: string | null;
  whatsapp: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function mapClient(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    whatsapp: row.whatsapp,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function normalizeWhatsappNumber(
  raw: string | undefined,
  defaultCountryCode: string,
): string | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  const trimmed = raw.trim();
  const country = defaultCountryCode.toUpperCase() as CountryCode;
  const parsed = trimmed.startsWith("+")
    ? parsePhoneNumberFromString(trimmed)
    : parsePhoneNumberFromString(trimmed, country);

  if (!parsed || !parsed.isValid()) {
    throw new Error(`Invalid WhatsApp phone number: "${raw}"`);
  }
  return parsed.number.replace(/^\+/, "");
}

export class ClientService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly getDefaultCountryCode: () => string,
  ) {}

  list(search?: string): Client[] {
    if (search && search.trim()) {
      const pattern = `%${search.trim().toLowerCase()}%`;
      return this.db
        .all<ClientRow>(
          `SELECT * FROM clients
           WHERE lower(name) LIKE ? OR lower(coalesce(email, '')) LIKE ? OR coalesce(whatsapp, '') LIKE ?
           ORDER BY lower(name) ASC`,
          pattern,
          pattern,
          pattern,
        )
        .map(mapClient);
    }
    return this.db.all<ClientRow>("SELECT * FROM clients ORDER BY lower(name) ASC").map(mapClient);
  }

  getById(id: string): Client | null {
    const row = this.db.get<ClientRow>("SELECT * FROM clients WHERE id = ?", id);
    return row ? mapClient(row) : null;
  }

  findByEmail(email: string): Client | null {
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      return null;
    }
    const row = this.db.get<ClientRow>("SELECT * FROM clients WHERE lower(email) = ?", normalized);
    return row ? mapClient(row) : null;
  }

  findByWhatsapp(phoneOrDigits: string): Client | null {
    const digits = phoneOrDigits.replace(/\D+/g, "");
    if (!digits) {
      return null;
    }
    const row = this.db.get<ClientRow>("SELECT * FROM clients WHERE whatsapp = ?", digits);
    return row ? mapClient(row) : null;
  }

  findByName(name: string): Client | null {
    const normalized = name.trim().toLowerCase();
    if (!normalized) {
      return null;
    }
    const row = this.db.get<ClientRow>("SELECT * FROM clients WHERE lower(name) = ?", normalized);
    return row ? mapClient(row) : null;
  }

  create(input: CreateClient): Client {
    const name = input.name.trim();
    if (!name) {
      throw new Error("Client name is required");
    }
    const email = input.email && input.email.trim() ? input.email.trim().toLowerCase() : null;
    const whatsapp = normalizeWhatsappNumber(input.whatsapp, this.getDefaultCountryCode());
    const notes = input.notes && input.notes.trim() ? input.notes.trim() : null;
    const now = new Date().toISOString();
    const id = nanoid();

    this.db.run(
      `INSERT INTO clients (id, name, email, whatsapp, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      name,
      email,
      whatsapp,
      notes,
      now,
      now,
    );

    const created = this.getById(id);
    if (!created) {
      throw new Error("Failed to read created client");
    }
    return created;
  }

  update(id: string, input: UpdateClient): Client | null {
    const existing = this.getById(id);
    if (!existing) {
      return null;
    }

    const name = input.name !== undefined ? input.name.trim() : existing.name;
    if (!name) {
      throw new Error("Client name is required");
    }
    const email =
      input.email !== undefined
        ? input.email.trim()
          ? input.email.trim().toLowerCase()
          : null
        : existing.email;
    const whatsapp =
      input.whatsapp !== undefined
        ? normalizeWhatsappNumber(input.whatsapp, this.getDefaultCountryCode())
        : existing.whatsapp;
    const notes =
      input.notes !== undefined ? (input.notes.trim() ? input.notes.trim() : null) : existing.notes;
    const now = new Date().toISOString();

    this.db.run(
      `UPDATE clients SET name = ?, email = ?, whatsapp = ?, notes = ?, updated_at = ? WHERE id = ?`,
      name,
      email,
      whatsapp,
      notes,
      now,
      id,
    );

    return this.getById(id);
  }

  delete(id: string): boolean {
    const result = this.db.run("DELETE FROM clients WHERE id = ?", id);
    return result.changes > 0;
  }
}
