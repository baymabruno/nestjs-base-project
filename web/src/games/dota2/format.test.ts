import { describe, expect, it } from "vitest";
import { periodDays, rolePeriodLabel, rolePeriodShort } from "./format";

describe("period labels", () => {
  it("names each period as its tab and as a label", () => {
    expect(rolePeriodShort("1d")).toBe("Último dia");
    expect(rolePeriodShort("14d")).toBe("14 dias");
    expect(rolePeriodLabel("7d")).toBe("Últimos 7 dias");
    expect(rolePeriodLabel("1d")).toBe("Último dia");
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
