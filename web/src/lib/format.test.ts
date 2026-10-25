import { describe, expect, it } from "vitest";
import en from "@/i18n/dictionaries/en.json";
import pt from "@/i18n/dictionaries/pt.json";
import { getFormat, periodLabel } from "./format";

describe("periodLabel", () => {
  it("shows the window of each source", () => {
    expect(periodLabel(pt.format, "public", 24, "7.41")).toBe("Últimas 24 h");
    expect(periodLabel(pt.format, "pro", 24, "7.41")).toBe("Patch 7.41");
    expect(periodLabel(pt.format, undefined, 24, "7.41")).toBe(
      "24 h (públicas) · patch 7.41 (pro)",
    );
  });

  it("works before the first calculation, without a patch", () => {
    expect(periodLabel(pt.format, "pro", 24, undefined)).toBe("Patch atual");
  });

  it("uses the language of the dictionary", () => {
    expect(periodLabel(en.format, "public", 24, "7.41")).toBe(
      en.format.lastHours.replace("{hours}", "24"),
    );
  });
});

describe("getFormat", () => {
  it("formats the numbers of each language", () => {
    expect(getFormat("pt").percent(0.564)).toBe("56,4%");
    expect(getFormat("en").percent(0.564)).toBe("56.4%");
    expect(getFormat("es").percent(0.564)).toBe("56,4%");
    expect(getFormat("pt").integer(12345)).toBe("12.345");
    expect(getFormat("en").integer(12345)).toBe("12,345");
    expect(getFormat("pt").points(0.012)).toBe("+1,2 p.p.");
    expect(getFormat("en").points(-0.012)).toBe("-1.2 pp");
  });

  it("writes the day in the order of each language", () => {
    expect(getFormat("pt").shortDay("2026-10-05")).toBe("05/10");
    expect(getFormat("es").shortDay("2026-10-05")).toBe("05/10");
    expect(getFormat("en").shortDay("2026-10-05")).toBe("10/05");
  });

  it("shows the time in Brasília in Portuguese and in UTC otherwise", () => {
    const iso = "2026-10-11T02:11:00Z";
    expect(getFormat("pt").dateTime(iso)).toBe("10/10 23:11");
    expect(getFormat("en").dateTime(iso)).toBe("10/11 02:11 UTC");
    expect(getFormat("es").dateTime(iso)).toBe("11/10 02:11 UTC");
  });
});
