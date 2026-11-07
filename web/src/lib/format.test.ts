import { describe, expect, it } from "vitest";
import { decimal, periodLabel, ttkLabel } from "./format";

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

describe("decimal", () => {
  it("uses the comma of pt-BR", () => {
    expect(decimal(0.333)).toBe("0,33");
    expect(decimal(83.33, 1)).toBe("83,3");
  });
});

describe("ttkLabel", () => {
  it("shows the milliseconds, one shot and the unknown", () => {
    expect(ttkLabel(1697)).toBe("1.697 ms");
    expect(ttkLabel(0)).toBe("1 tiro");
    expect(ttkLabel(null)).toBe("–");
    expect(ttkLabel(undefined)).toBe("–");
  });
});
