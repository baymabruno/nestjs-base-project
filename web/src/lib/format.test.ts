import { describe, expect, it } from "vitest";
import { decimal } from "./format";

describe("decimal", () => {
  it("uses the comma of pt-BR", () => {
    expect(decimal(0.333)).toBe("0,33");
    expect(decimal(83.33, 1)).toBe("83,3");
  });
});
