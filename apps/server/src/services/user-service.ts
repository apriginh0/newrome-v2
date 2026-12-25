import crypto from "node:crypto";
import { nanoid } from "nanoid";
import type { CreateTeamUser, PermissionLevel, TeamUser, UpdateTeamUser } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  role_label: string;
  permission_level: PermissionLevel;
  password_hash: string;
  active: number;
  created_at: string;
  updated_at: string;
}

interface SessionJoinRow {
  session_id: string;
  user_id: string;
  last_activity_at: string;
  expires_at: string;
  username: string;
  display_name: string;
  role_label: string;
  permission_level: PermissionLevel;
  active: number;
  created_at: string;
  updated_at: string;
}

export type SessionValidationResult =
  | { valid: true; sessionId: string; user: TeamUser; expiresAt: string }
  | { valid: false; reason: "invalid" | "expired" | "idle" | "inactive" };

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS);
    const expected = Buffer.from(expectedHex, "hex");
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Computes the next occurrence of `cutoffHour:00:00` in the office's IANA timezone.
 * Example (America/Sao_Paulo, cutoffHour = 4):
 * - At 01:30 BRT -> expires today at 04:00 BRT
 * - At 09:00 BRT -> expires tomorrow at 04:00 BRT
 */
export function computeNextDailyCutoffIso(
  cutoffHour = 4,
  timeZone = "America/Sao_Paulo",
  now = new Date(),
): string {
  const safeHour = Math.max(0, Math.min(23, Math.floor(cutoffHour)));
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const hour = get("hour") === 24 ? 0 : get("hour");
    const elapsedTodayMs =
      ((hour * 60 + get("minute")) * 60 + get("second")) * 1000 + now.getMilliseconds();
    const targetOffsetMs = safeHour * 3_600_000;
    const deltaMs =
      elapsedTodayMs < targetOffsetMs
        ? targetOffsetMs - elapsedTodayMs
        : 24 * 3_600_000 - elapsedTodayMs + targetOffsetMs;
    return new Date(now.getTime() + deltaMs).toISOString();
  } catch {
    return new Date(now.getTime() + 12 * 3_600_000).toISOString();
  }
}

function mapUser(row: UserRow): TeamUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    roleLabel: row.role_label,
    permissionLevel: row.permission_level,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class UserService {
  constructor(private readonly db: DatabaseDriver) {}

  isTeamMode(): boolean {
    const row = this.db.get<{ cnt: number }>("SELECT count(*) AS cnt FROM users WHERE active = 1");
    return (row?.cnt ?? 0) > 0;
  }

  countActiveUsers(): number {
    const row = this.db.get<{ cnt: number }>("SELECT count(*) AS cnt FROM users WHERE active = 1");
    return row?.cnt ?? 0;
  }

  private countActiveAdmins(excludeUserId?: string): number {
    if (excludeUserId) {
      const row = this.db.get<{ cnt: number }>(
        "SELECT count(*) AS cnt FROM users WHERE active = 1 AND permission_level = 'level_4' AND id != ?",
        excludeUserId,
      );
      return row?.cnt ?? 0;
    }
    const row = this.db.get<{ cnt: number }>(
      "SELECT count(*) AS cnt FROM users WHERE active = 1 AND permission_level = 'level_4'",
    );
    return row?.cnt ?? 0;
  }

  listUsers(): TeamUser[] {
    const rows = this.db.all<UserRow>(
      "SELECT * FROM users ORDER BY active DESC, permission_level DESC, display_name ASC",
    );
    return rows.map(mapUser);
  }

  getById(id: string): TeamUser | null {
    const row = this.db.get<UserRow>("SELECT * FROM users WHERE id = ?", id);
    return row ? mapUser(row) : null;
  }

  createUser(input: CreateTeamUser): TeamUser {
    const username = input.username.trim().toLowerCase();
    const existing = this.db.get<{ id: string }>(
      "SELECT id FROM users WHERE lower(username) = ?",
      username,
    );
    if (existing) {
      throw new Error(`Username "${username}" is already in use`);
    }
    // First user created when enabling team mode must be level_4 (Admin)
    if (!this.isTeamMode() && input.permissionLevel !== "level_4") {
      throw new Error("The first team user must have level_4 (Administrator) permissions");
    }

    const now = new Date().toISOString();
    const id = `usr_${nanoid(12)}`;
    const passwordHash = hashPassword(input.password);
    this.db.run(
      `INSERT INTO users
        (id, username, display_name, role_label, permission_level, password_hash, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      id,
      username,
      input.displayName.trim(),
      (input.roleLabel ?? "").trim(),
      input.permissionLevel,
      passwordHash,
      now,
      now,
    );
    return this.getById(id)!;
  }

  updateUser(id: string, patch: UpdateTeamUser): TeamUser | null {
    const existing = this.db.get<UserRow>("SELECT * FROM users WHERE id = ?", id);
    if (!existing) return null;

    const nextLevel = patch.permissionLevel ?? existing.permission_level;
    const nextActive = patch.active ?? existing.active === 1;
    const isLosingAdmin =
      existing.active === 1 &&
      existing.permission_level === "level_4" &&
      (!nextActive || nextLevel !== "level_4");

    if (isLosingAdmin && this.countActiveAdmins(id) === 0) {
      throw new Error("Cannot deactivate or demote the last active level_4 Administrator");
    }

    const now = new Date().toISOString();
    const nextPasswordHash = patch.password ? hashPassword(patch.password) : existing.password_hash;
    this.db.run(
      `UPDATE users
       SET display_name = ?, role_label = ?, permission_level = ?, password_hash = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      patch.displayName?.trim() ?? existing.display_name,
      patch.roleLabel !== undefined ? patch.roleLabel.trim() : existing.role_label,
      nextLevel,
      nextPasswordHash,
      nextActive ? 1 : 0,
      now,
      id,
    );

    if (!nextActive || patch.password) {
      this.revokeUserSessions(id);
    }

    return this.getById(id);
  }

  deleteUser(id: string): boolean {
    const existing = this.db.get<UserRow>("SELECT * FROM users WHERE id = ?", id);
    if (!existing) return false;
    if (
      existing.active === 1 &&
      existing.permission_level === "level_4" &&
      this.countActiveAdmins(id) === 0
    ) {
      throw new Error("Cannot delete the last active level_4 Administrator");
    }
    this.db.run("DELETE FROM users WHERE id = ?", id);
    return true;
  }

  login(
    username: string,
    password: string,
    options: { cutoffHour?: number; timeZone?: string; now?: Date } = {},
  ): { token: string; sessionId: string; expiresAt: string; user: TeamUser } | null {
    const normalized = username.trim().toLowerCase();
    const row = this.db.get<UserRow>("SELECT * FROM users WHERE lower(username) = ?", normalized);
    if (!row || row.active !== 1) return null;
    if (!verifyPassword(password, row.password_hash)) return null;

    const now = options.now ?? new Date();
    const nowIso = now.toISOString();
    const expiresAt = computeNextDailyCutoffIso(
      options.cutoffHour ?? 4,
      options.timeZone ?? "America/Sao_Paulo",
      now,
    );
    const token = `nrs_${crypto.randomBytes(32).toString("hex")}`;
    const sessionId = `ses_${nanoid(12)}`;

    this.db.run(
      `INSERT INTO user_sessions (id, user_id, token_hash, created_at, last_activity_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      sessionId,
      row.id,
      hashSessionToken(token),
      nowIso,
      nowIso,
      expiresAt,
    );

    return { token, sessionId, expiresAt, user: mapUser(row) };
  }

  validateSession(
    rawToken: string,
    options: { idleMinutes?: number; touchActivity?: boolean; now?: Date } = {},
  ): SessionValidationResult {
    const tokenHash = hashSessionToken(rawToken);
    const row = this.db.get<SessionJoinRow>(
      `SELECT
        s.id AS session_id,
        s.user_id,
        s.last_activity_at,
        s.expires_at,
        u.username,
        u.display_name,
        u.role_label,
        u.permission_level,
        u.active,
        u.created_at,
        u.updated_at
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
      tokenHash,
    );
    if (!row) {
      return { valid: false, reason: "invalid" };
    }
    if (row.active !== 1) {
      this.db.run("DELETE FROM user_sessions WHERE id = ?", row.session_id);
      return { valid: false, reason: "inactive" };
    }

    const now = options.now ?? new Date();
    const nowMs = now.getTime();
    const expiresMs = Date.parse(row.expires_at);
    if (!Number.isFinite(expiresMs) || nowMs >= expiresMs) {
      this.db.run("DELETE FROM user_sessions WHERE id = ?", row.session_id);
      return { valid: false, reason: "expired" };
    }

    const idleMinutes = Math.max(1, options.idleMinutes ?? 30);
    const lastActivityMs = Date.parse(row.last_activity_at);
    if (!Number.isFinite(lastActivityMs) || nowMs - lastActivityMs >= idleMinutes * 60_000) {
      this.db.run("DELETE FROM user_sessions WHERE id = ?", row.session_id);
      return { valid: false, reason: "idle" };
    }

    if (options.touchActivity !== false) {
      this.db.run(
        "UPDATE user_sessions SET last_activity_at = ? WHERE id = ?",
        now.toISOString(),
        row.session_id,
      );
    }

    return {
      valid: true,
      sessionId: row.session_id,
      expiresAt: row.expires_at,
      user: {
        id: row.user_id,
        username: row.username,
        displayName: row.display_name,
        roleLabel: row.role_label,
        permissionLevel: row.permission_level,
        active: row.active === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    };
  }

  logoutByToken(rawToken: string): string | null {
    const tokenHash = hashSessionToken(rawToken);
    const row = this.db.get<{ id: string }>(
      "SELECT id FROM user_sessions WHERE token_hash = ?",
      tokenHash,
    );
    if (!row) return null;
    this.db.run("DELETE FROM user_sessions WHERE id = ?", row.id);
    return row.id;
  }

  revokeUserSessions(userId: string): string[] {
    const rows = this.db.all<{ id: string }>(
      "SELECT id FROM user_sessions WHERE user_id = ?",
      userId,
    );
    this.db.run("DELETE FROM user_sessions WHERE user_id = ?", userId);
    return rows.map((r) => r.id);
  }

  revokeAllSessions(): string[] {
    const rows = this.db.all<{ id: string }>("SELECT id FROM user_sessions");
    this.db.run("DELETE FROM user_sessions");
    return rows.map((r) => r.id);
  }

  purgeExpiredSessions(idleMinutes = 30, now = new Date()): string[] {
    const nowIso = now.toISOString();
    const idleCutoffIso = new Date(now.getTime() - idleMinutes * 60_000).toISOString();
    const rows = this.db.all<{ id: string }>(
      "SELECT id FROM user_sessions WHERE expires_at <= ? OR last_activity_at <= ?",
      nowIso,
      idleCutoffIso,
    );
    if (rows.length > 0) {
      this.db.run(
        "DELETE FROM user_sessions WHERE expires_at <= ? OR last_activity_at <= ?",
        nowIso,
        idleCutoffIso,
      );
    }
    return rows.map((r) => r.id);
  }
}
