import { describe, expect, it } from "vitest";
import {
  extractCivilDateKey,
  formatCivilDate,
  getLocalTodayDateKey,
  isCivilDateOverdue,
} from "./format";

describe("formatCivilDate & isCivilDateOverdue (regressão de fuso horário em prazos)", () => {
  it("preserva o dia civil exato YYYY-MM-DD sem deslocar para o dia anterior em UTC-3", () => {
    expect(extractCivilDateKey("2026-12-28")).toBe("2026-12-28");
    expect(extractCivilDateKey("2026-12-28T00:00:00.000Z")).toBe("2026-12-28");
    expect(formatCivilDate("2026-12-28", "pt-BR")).toBe("28/12/2026");
    expect(formatCivilDate("2026-12-28T00:00:00.000Z", "pt-BR")).toBe("28/12/2026");
    expect(formatCivilDate("2026-12-28", "en-US")).toBe("12/28/2026");
  });

  it("não marca o prazo de hoje como atrasado mesmo às 23:59 local", () => {
    const lateTonight = new Date(2026, 11, 28, 23, 59, 0);
    expect(getLocalTodayDateKey(lateTonight)).toBe("2026-12-28");
    expect(isCivilDateOverdue("2026-12-28", lateTonight)).toBe(false);
    expect(isCivilDateOverdue("2026-12-27", lateTonight)).toBe(true);
    expect(isCivilDateOverdue("2026-12-29", lateTonight)).toBe(false);
  });
});
