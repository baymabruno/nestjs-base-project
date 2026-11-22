import { describe, expect, it } from "vitest";
import { ttkLabel } from "./format";

describe("ttkLabel", () => {
  it("shows the milliseconds, one shot and the unknown", () => {
    expect(ttkLabel(1697)).toBe("1.697 ms");
    expect(ttkLabel(0)).toBe("1 tiro");
    expect(ttkLabel(null)).toBe("–");
    expect(ttkLabel(undefined)).toBe("–");
  });
});
