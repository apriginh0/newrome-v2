const MAX_BODY_BYTES = 16 * 1024;
const MAX_EVENTS_PER_INSTALL_PER_HOUR = 60;
const VALID_EVENT_TYPES = new Set(["error", "heartbeat", "diagnostic"]);
const encoder = new TextEncoder();

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ba = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

function getBearerToken(request) {
  const header = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function clampString(value, maxLen) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function sanitizePayload(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const allowed = [
    "mode",
    "panicPaused",
    "whatsappStatus",
    "emailStatus",
    "aiProvider",
    "storageSecure",
    "uptimeSeconds",
    "memoryRssMb",
    "nodeVersion",
    "arch",
    "teamMode",
    "usersCount",
    "lanEnabled",
  ];
  const out = {};
  for (const key of allowed) {
    if (key in raw) {
      const val = raw[key];
      if (typeof val === "boolean" || typeof val === "number") {
        out[key] = val;
      } else if (typeof val === "string") {
        out[key] = val.slice(0, 64);
      }
    }
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : null;
}

async function handleIngest(request, env) {
  if (!env.INGEST_TOKEN) {
    return jsonResponse({ error: "Worker misconfigured" }, 500);
  }
  const token = getBearerToken(request);
  if (!token || !timingSafeEqual(token, env.INGEST_TOKEN)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const contentLength = Number(request.headers.get("Content-Length") ?? "0");
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Payload too large" }, 413);
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Payload too large" }, 413);
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid payload" }, 400);
  }

  const installId = clampString(body.installId, 64);
  const appVersion = clampString(body.appVersion, 32);
  const os = clampString(body.os, 32);
  const eventType = clampString(body.eventType, 16);

  if (!installId || !appVersion || !os || !eventType || !VALID_EVENT_TYPES.has(eventType)) {
    return jsonResponse({ error: "Missing or invalid required fields" }, 400);
  }

  const moduleName = clampString(body.module, 64);
  const errorCode = clampString(body.errorCode, 64);
  const message = clampString(body.message, 500);
  const payloadJson = sanitizePayload(body.payload);

  // Simple D1-backed per-installation hourly rate limit to protect free quota from error loops
  const recent = await env.DB.prepare(
    `SELECT count(*) AS cnt FROM telemetry_events
     WHERE install_id = ? AND created_at >= datetime('now', '-1 hour')`,
  )
    .bind(installId)
    .first();
  if (Number(recent?.cnt ?? 0) >= MAX_EVENTS_PER_INSTALL_PER_HOUR) {
    return jsonResponse({ error: "Rate limit exceeded" }, 429);
  }

  await env.DB.prepare(
    `INSERT INTO telemetry_events
      (install_id, app_version, os, event_type, module, error_code, message, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(installId, appVersion, os, eventType, moduleName, errorCode, message, payloadJson)
    .run();

  return jsonResponse({ ok: true }, 201);
}

async function handleList(request, env, url) {
  if (!env.ADMIN_TOKEN) {
    return jsonResponse({ error: "Worker misconfigured" }, 500);
  }
  const token = getBearerToken(request);
  if (!token || !timingSafeEqual(token, env.ADMIN_TOKEN)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const rawLimit = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 50;
  const eventType = url.searchParams.get("eventType");

  if (eventType && !VALID_EVENT_TYPES.has(eventType)) {
    return jsonResponse({ error: "Invalid eventType filter" }, 400);
  }

  const stmt = eventType
    ? env.DB.prepare(
        `SELECT * FROM telemetry_events WHERE event_type = ? ORDER BY id DESC LIMIT ?`,
      ).bind(eventType, limit)
    : env.DB.prepare(`SELECT * FROM telemetry_events ORDER BY id DESC LIMIT ?`).bind(limit);

  const { results } = await stmt.all();
  return jsonResponse({ events: results });
}

async function handlePrune(request, env, url) {
  if (!env.ADMIN_TOKEN) {
    return jsonResponse({ error: "Worker misconfigured" }, 500);
  }
  const token = getBearerToken(request);
  if (!token || !timingSafeEqual(token, env.ADMIN_TOKEN)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const rawDays = Number(url.searchParams.get("days") ?? "90");
  const days = Number.isFinite(rawDays) ? Math.max(7, Math.min(365, Math.floor(rawDays))) : 90;
  const result = await env.DB.prepare(
    `DELETE FROM telemetry_events WHERE created_at < datetime('now', ?)`,
  )
    .bind(`-${days} days`)
    .run();

  return jsonResponse({ ok: true, deleted: result.meta?.changes ?? 0, retentionDays: days });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true });
    }

    if (request.method === "POST" && url.pathname === "/v1/telemetry") {
      return handleIngest(request, env);
    }

    if (request.method === "GET" && url.pathname === "/v1/telemetry") {
      return handleList(request, env, url);
    }

    if (request.method === "DELETE" && url.pathname === "/v1/telemetry/prune") {
      return handlePrune(request, env, url);
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};
