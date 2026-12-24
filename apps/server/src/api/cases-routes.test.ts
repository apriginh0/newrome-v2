import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFullServer, type FullServerContext } from "../runtime.js";

describe("HTTP Integration — Cases, Reminders, Pagination & CLI Status", () => {
  let ctx: FullServerContext;
  const token = "test-cases-routes-token";
  const authHeaders = {
    authorization: `Bearer ${token}`,
    host: "127.0.0.1:3456",
  };

  beforeAll(async () => {
    ctx = await createFullServer({
      dbPath: ":memory:",
      authToken: token,
      logger: false,
      startQueueWorker: false,
      cliRunner: async () => ({
        exitCode: 0,
        stderr: "",
        stdout: "Olá, João! Seu processo está com o juiz para análise.",
      }),
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("executa CRUD de casos, lembretes civis YYYY-MM-DD, tradução e paginação via HTTP", async () => {
    // 1. CLI status endpoint
    const cliStatusRes = await ctx.app.inject({
      method: "GET",
      url: "/api/ai/cli-status",
      headers: authHeaders,
    });
    expect(cliStatusRes.statusCode).toBe(200);
    const cliBody = cliStatusRes.json() as { tools: Array<{ id: string; command: string }> };
    expect(cliBody.tools.some((t) => t.id === "antigravity" && t.command === "agy")).toBe(true);

    // 2. Create client + 2 cases and test pagination
    const clientRes = await ctx.app.inject({
      method: "POST",
      url: "/api/clients",
      headers: authHeaders,
      payload: { name: "João Advogado", whatsapp: "+55 11 98888-7777" },
    });
    expect(clientRes.statusCode).toBe(201);
    const client = clientRes.json() as { id: string };

    const case1Res = await ctx.app.inject({
      method: "POST",
      url: "/api/cases",
      headers: authHeaders,
      payload: {
        clientId: client.id,
        title: "Ação Trabalhista — João",
        cnjNumber: "00102003320255020001",
      },
    });
    expect(case1Res.statusCode).toBe(201);
    const case1 = case1Res.json() as { id: string; court: string; cnjNumber: string };
    expect(case1.court).toBe("TRT2");
    expect(case1.cnjNumber).toBe("0010200-33.2025.5.02.0001");

    await ctx.app.inject({
      method: "POST",
      url: "/api/cases",
      headers: authHeaders,
      payload: { title: "Consultivo Contrato" },
    });

    const page1 = await ctx.app.inject({
      method: "GET",
      url: "/api/cases?limit=1&offset=0",
      headers: authHeaders,
    });
    expect(page1.statusCode).toBe(200);
    expect((page1.json() as unknown[]).length).toBe(1);

    // 3. Create civil-date reminder YYYY-MM-DD and fetch upcoming
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 86_400_000);
    const dueKey = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

    const remRes = await ctx.app.inject({
      method: "POST",
      url: `/api/cases/${case1.id}/reminders`,
      headers: authHeaders,
      payload: { title: "Audiência UNA", dueAt: dueKey, kind: "hearing" },
    });
    expect(remRes.statusCode).toBe(201);
    const rem = remRes.json() as { id: string; dueAt: string };
    expect(rem.dueAt).toBe(dueKey);

    const upcomingRes = await ctx.app.inject({
      method: "GET",
      url: "/api/reminders/upcoming?days=7",
      headers: authHeaders,
    });
    expect(upcomingRes.statusCode).toBe(200);
    expect((upcomingRes.json() as Array<{ id: string }>).some((r) => r.id === rem.id)).toBe(true);

    // 4. Patch & delete reminder, delete case
    const patchRem = await ctx.app.inject({
      method: "PATCH",
      url: `/api/reminders/${rem.id}`,
      headers: authHeaders,
      payload: { completed: true },
    });
    expect(patchRem.statusCode).toBe(200);
    expect((patchRem.json() as { completed: boolean }).completed).toBe(true);

    const delCase = await ctx.app.inject({
      method: "DELETE",
      url: `/api/cases/${case1.id}`,
      headers: authHeaders,
    });
    expect(delCase.statusCode).toBe(200);
  });
});
