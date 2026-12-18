import { describe, expect, it } from "vitest";
import { formatDate, formatPeriod, fromParts, rangeOk, toParts } from "./dates";

describe("fromParts / toParts", () => {
  it("année seule, mois et année, vide", () => {
    expect(fromParts({ month: "", year: " 2023 " })).toEqual({ iso: "2023" });
    expect(fromParts({ month: "03", year: "2023" })).toEqual({ iso: "2023-03" });
    expect(fromParts({ month: "", year: "" })).toEqual({ iso: null });
  });
  it("refuse les formes que le processus natif refuse", () => {
    for (const year of ["23", "1899", "2101", "２０２３", "20a3"]) expect(fromParts({ month: "", year })).toEqual({ code: "format" });
    expect(fromParts({ month: "13", year: "2023" })).toEqual({ code: "format" });
    expect(fromParts({ month: "03", year: "" })).toEqual({ code: "month_without_year" });
  });
  it("aller-retour", () => {
    expect(toParts("2023-03")).toEqual({ year: "2023", month: "03" });
    expect(toParts("2023")).toEqual({ year: "2023", month: "" });
    expect(toParts(null)).toEqual({ year: "", month: "" });
  });
});

describe("rangeOk (mêmes cas qu'en Rust)", () => {
  it.each([
    ["2021", "2023", true],
    ["2023-05", "2023", true],
    ["2023-05", "2023-05", true],
    [null, "2020", true],
    ["2023-06", "2023-05", false],
    ["2024", "2023-12", false],
  ] as const)("%s → %s : %s", (start, end, ok) => {
    expect(rangeOk(start, end)).toBe(ok);
  });
});

describe("affichage", () => {
  it("dates", () => {
    expect(formatDate("2023-03")).toBe("mars 2023");
    expect(formatDate("2025-08")).toBe("août 2025");
    expect(formatDate("2023")).toBe("2023");
  });
  it("périodes", () => {
    expect(formatPeriod("2023-03", null, true)).toBe("mars 2023 – aujourd'hui");
    expect(formatPeriod("2021", "2023")).toBe("2021 – 2023");
    expect(formatPeriod("2023", "2023")).toBe("2023");
    expect(formatPeriod("2024", null)).toBe("2024");
    expect(formatPeriod("2024", null, true)).toBe("2024 – aujourd'hui");
    expect(formatPeriod(null, "2022-06")).toBe("jusqu'en juin 2022");
    expect(formatPeriod(null, null, true)).toBe("en cours");
    expect(formatPeriod(null, null)).toBeNull();
  });
});
