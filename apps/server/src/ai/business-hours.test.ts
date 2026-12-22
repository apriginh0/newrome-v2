import { describe, expect, it } from "vitest";
import type { BusinessHours } from "@newrome/shared";
import { isWithinBusinessHours } from "./business-hours.js";

const CONFIG: BusinessHours = {
  enabled: true,
  timezone: "UTC",
  days: {
    "0": { enabled: false, start: "09:00", end: "18:00" },
    "1": { enabled: true, start: "09:00", end: "18:00" },
    "2": { enabled: true, start: "09:00", end: "18:00" },
    "3": { enabled: true, start: "09:00", end: "18:00" },
    "4": { enabled: true, start: "09:00", end: "18:00" },
    "5": { enabled: true, start: "09:00", end: "18:00" },
    "6": { enabled: false, start: "09:00", end: "13:00" },
  },
  outsideBehavior: "copilot",
  outsideMessage: "Fora do expediente.",
};

describe("isWithinBusinessHours", () => {
  it("respeita horário e dia da semana configurados", () => {
    // 2026-12-21 is Monday
    expect(isWithinBusinessHours(CONFIG, new Date("2026-12-21T10:30:00Z"))).toBe(true);
    expect(isWithinBusinessHours(CONFIG, new Date("2026-12-21T19:00:00Z"))).toBe(false);
    // 2026-12-20 is Sunday
    expect(isWithinBusinessHours(CONFIG, new Date("2026-12-20T12:00:00Z"))).toBe(false);
    expect(
      isWithinBusinessHours({ ...CONFIG, enabled: false }, new Date("2026-12-20T03:00:00Z")),
    ).toBe(true);
  });
});
