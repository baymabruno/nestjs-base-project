import { describe, expect, it } from "vitest";
import { periodDays, periodLabel } from "./format";

describe("periodLabel", () => {
  it("shows the window of each source", () => {
    expect(periodLabel("public", 24, "7.41")).toBe("Últimas 24 h");
    expect(periodLabel("pro", 24, "7.41")).toBe("Patch 7.41");
    expect(periodLabel(undefined, 24, "7.41")).toBe(
      "24 h (públicas) · patch 7.41 (pro)",
    );
  });

  it("works before the first calculation, without a patch", () => {
    expect(periodLabel("pro", 24, undefined)).toBe("Patch atual");
  });
});

describe("periodDays", () => {
  it("writes the month once when the days share it", () => {
    expect(periodDays("2026-11-21", "2026-11-21")).toBe("21/11");
    expect(periodDays("2026-11-15", "2026-11-21")).toBe("15 a 21/11");
    expect(periodDays("2026-10-28", "2026-11-10")).toBe("28/10 a 10/11");
    expect(periodDays(null, "2026-11-21")).toBe("");
  });
});
