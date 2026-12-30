import type { PermissionLevel, TeamUser } from "@newrome/shared";

declare module "fastify" {
  interface FastifyRequest {
    authUser?: TeamUser | null;
    authSessionId?: string | null;
  }
}

export function formatActorDisplay(user: TeamUser | null | undefined): string | null {
  if (!user) return null;
  return user.roleLabel ? `${user.displayName} (${user.roleLabel})` : user.displayName;
}

/**
 * Resolves the minimum required permission level for an authenticated `/api/*` route.
 * Fail-closed: any unrecognized write route defaults to `level_4` (Administrator).
 */
export function resolveRequiredPermission(method: string, urlPath: string): PermissionLevel {
  const m = method.toUpperCase();

  // Level 4 exclusive reads & admin endpoints
  if (
    urlPath === "/api/settings" ||
    urlPath.startsWith("/api/users") ||
    urlPath.startsWith("/api/extension/") ||
    urlPath.startsWith("/api/network/") ||
    urlPath.startsWith("/api/backup/") ||
    urlPath.startsWith("/api/retention/") ||
    urlPath.startsWith("/api/channels/") ||
    urlPath === "/api/ai/test" ||
    urlPath === "/api/ai/cli-status" ||
    urlPath.startsWith("/api/ai/ollama/") ||
    urlPath === "/api/diagnostics/logs" ||
    urlPath === "/api/diagnostics/bundle" ||
    urlPath === "/api/diagnostics/telemetry-test" ||
    urlPath === "/api/clients/export-csv" ||
    urlPath === "/api/clients/import-csv" ||
    urlPath === "/api/audit/export-csv" ||
    /^\/api\/clients\/[^/]+\/export$/.test(urlPath)
  ) {
    return "level_4";
  }

  // Authenticated auth self-service & UI error reporting
  if (
    urlPath === "/api/auth/me" ||
    urlPath === "/api/auth/logout" ||
    urlPath === "/api/diagnostics/client-error"
  ) {
    return "level_1";
  }

  // All remaining GET operational reads are allowed for level_1+
  if (m === "GET") {
    return "level_1";
  }

  // Level 1 operational writes (preparation, RAG, DJEN/DataJud sync/translation, triage, draft editing)
  if (
    (m === "POST" &&
      (urlPath === "/api/documents" ||
        urlPath === "/api/documents/ask" ||
        urlPath === "/api/leads" ||
        urlPath === "/api/cases/clip" ||
        urlPath === "/api/cases/sync-datajud-batch" ||
        urlPath === "/api/djen/sync" ||
        /^\/api\/cases\/[^/]+\/reminders$/.test(urlPath) ||
        /^\/api\/cases\/[^/]+\/sync-datajud$/.test(urlPath) ||
        /^\/api\/cases\/[^/]+\/translate-update$/.test(urlPath) ||
        /^\/api\/djen\/publications\/[^/]+\/translate$/.test(urlPath) ||
        /^\/api\/(clients|leads)\/[^/]+\/files$/.test(urlPath) ||
        /^\/api\/(clients|leads)\/[^/]+\/checklist$/.test(urlPath) ||
        /^\/api\/leads\/[^/]+\/prepare-proposal$/.test(urlPath))) ||
    (m === "PATCH" &&
      (/^\/api\/reminders\/[^/]+$/.test(urlPath) ||
        /^\/api\/djen\/publications\/[^/]+$/.test(urlPath) ||
        /^\/api\/drafts\/[^/]+$/.test(urlPath) ||
        /^\/api\/files\/[^/]+$/.test(urlPath) ||
        /^\/api\/checklist\/[^/]+$/.test(urlPath) ||
        /^\/api\/leads\/[^/]+\/qualification$/.test(urlPath)))
  ) {
    return "level_1";
  }

  // Level 2 operational writes (client replies, copilot approve/reject, clients/cases/leads, panic ON)
  if (
    (m === "POST" &&
      (urlPath === "/api/clients" ||
        urlPath === "/api/cases" ||
        urlPath === "/api/panic" ||
        /^\/api\/conversations\/[^/]+\/reply$/.test(urlPath) ||
        /^\/api\/conversations\/[^/]+\/resume$/.test(urlPath) ||
        /^\/api\/drafts\/[^/]+\/approve$/.test(urlPath) ||
        /^\/api\/drafts\/[^/]+\/reject$/.test(urlPath) ||
        /^\/api\/leads\/[^/]+\/convert$/.test(urlPath) ||
        /^\/api\/leads\/[^/]+\/confirm-signed$/.test(urlPath) ||
        /^\/api\/(clients|leads)\/[^/]+\/request-pending-docs$/.test(urlPath))) ||
    (m === "PATCH" &&
      (/^\/api\/clients\/[^/]+$/.test(urlPath) ||
        /^\/api\/cases\/[^/]+$/.test(urlPath) ||
        /^\/api\/leads\/[^/]+$/.test(urlPath)))
  ) {
    return "level_2";
  }

  // Level 3 coordination writes (guidelines, evals, templates & dispatch, contracts/playbooks, operational deletes)
  if (
    urlPath === "/api/ai/chat" ||
    urlPath === "/api/guidelines" ||
    /^\/api\/guidelines\/[^/]+$/.test(urlPath) ||
    urlPath === "/api/evals" ||
    urlPath === "/api/evals/run" ||
    /^\/api\/evals\/[^/]+$/.test(urlPath) ||
    urlPath === "/api/templates" ||
    /^\/api\/templates\/[^/]+(\/(preview|dispatch))?$/.test(urlPath) ||
    urlPath === "/api/contracts" ||
    /^\/api\/contracts\/[^/]+$/.test(urlPath) ||
    urlPath === "/api/intake/playbooks" ||
    urlPath === "/api/intake/playbooks/reset-defaults" ||
    /^\/api\/intake\/playbooks\/[^/]+$/.test(urlPath) ||
    (m === "DELETE" &&
      (/^\/api\/cases\/[^/]+$/.test(urlPath) ||
        /^\/api\/reminders\/[^/]+$/.test(urlPath) ||
        /^\/api\/documents\/[^/]+$/.test(urlPath) ||
        /^\/api\/leads\/[^/]+$/.test(urlPath) ||
        /^\/api\/files\/[^/]+$/.test(urlPath) ||
        /^\/api\/checklist\/[^/]+$/.test(urlPath)))
  ) {
    return "level_3";
  }

  // Fail-closed: everything else (including DELETE /api/clients/:id LGPD purge) requires level_4
  return "level_4";
}
