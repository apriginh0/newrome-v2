import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageDebouncer } from "./message-debouncer.js";

describe("MessageDebouncer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("agrupa múltiplas mensagens curtas dentro da janela de silêncio em uma única entrega", async () => {
    vi.useFakeTimers();
    const flushed: Array<{ combinedText: string; messageIds: string[] }> = [];
    const debouncer = new MessageDebouncer(
      () => 3000,
      (merged) => {
        flushed.push({ combinedText: merged.combinedText, messageIds: merged.messageIds });
      },
    );

    const base = {
      contactName: "Lucas",
      contactAddress: "5511999998888@s.whatsapp.net",
      clientId: null,
      timestamp: new Date(),
    };

    debouncer.enqueue("5511999998888", { ...base, messageId: "m1", text: "Oi" });
    vi.advanceTimersByTime(1500);
    debouncer.enqueue("5511999998888", { ...base, messageId: "m2", text: "tudo bem?" });
    vi.advanceTimersByTime(1500);
    debouncer.enqueue("5511999998888", { ...base, messageId: "m3", text: "qual o horário" });
    vi.advanceTimersByTime(1500);
    expect(flushed).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1600);
    expect(flushed).toHaveLength(1);
    expect(flushed[0]?.combinedText).toBe("Oi\ntudo bem?\nqual o horário");
    expect(flushed[0]?.messageIds).toEqual(["m1", "m2", "m3"]);
  });
});
