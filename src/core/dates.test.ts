import { describe, expect, it } from "vitest";
import {
  checkRange,
  comparePartialDates,
  formatPartialDateFr,
  precisionOf,
  validatePartialDate,
} from "./dates";

describe("precisionOf", () => {
  it("déduit la précision des champs présents", () => {
    expect(precisionOf({ year: 2023 })).toBe("year");
    expect(precisionOf({ year: 2023, month: 3 })).toBe("month");
    expect(precisionOf({ year: 2023, month: 3, day: 5 })).toBe("day");
  });
});

describe("validatePartialDate", () => {
  it("accepte des dates valides à chaque précision", () => {
    expect(validatePartialDate({ year: 2025 })).toEqual([]);
    expect(validatePartialDate({ year: 2025, month: 10 })).toEqual([]);
    expect(validatePartialDate({ year: 2024, month: 2, day: 29 })).toEqual([]);
  });

  it("refuse les valeurs hors bornes", () => {
    expect(validatePartialDate({ year: 1899 })).toContain("year_out_of_range");
    expect(validatePartialDate({ year: 2101 })).toContain("year_out_of_range");
    expect(validatePartialDate({ year: 2023.5 })).toContain("year_out_of_range");
    expect(validatePartialDate({ year: 2023, month: 0 })).toContain("month_out_of_range");
    expect(validatePartialDate({ year: 2023, month: 13 })).toContain("month_out_of_range");
  });

  it("refuse un jour inexistant dans le mois", () => {
    expect(validatePartialDate({ year: 2023, month: 2, day: 29 })).toContain("day_out_of_range");
    expect(validatePartialDate({ year: 2023, month: 4, day: 31 })).toContain("day_out_of_range");
    expect(validatePartialDate({ year: 2023, month: 4, day: 0 })).toContain("day_out_of_range");
  });

  it("refuse un jour sans mois", () => {
    expect(validatePartialDate({ year: 2023, day: 5 })).toContain("day_without_month");
  });
});

describe("formatPartialDateFr", () => {
  it("formate selon la précision", () => {
    expect(formatPartialDateFr({ year: 2025 })).toBe("2025");
    expect(formatPartialDateFr({ year: 2025, month: 10 })).toBe("octobre 2025");
    expect(formatPartialDateFr({ year: 2025, month: 8, day: 14 })).toBe("14 août 2025");
    expect(formatPartialDateFr({ year: 2025, month: 3, day: 1 })).toBe("1er mars 2025");
  });
});

describe("comparePartialDates", () => {
  it("ordonne par année puis mois puis jour", () => {
    expect(comparePartialDates({ year: 2022 }, { year: 2023 })).toBeLessThan(0);
    expect(comparePartialDates({ year: 2023, month: 5 }, { year: 2023, month: 2 })).toBeGreaterThan(0);
    expect(comparePartialDates({ year: 2023, month: 5, day: 1 }, { year: 2023, month: 5, day: 9 })).toBeLessThan(0);
  });

  it("ne tranche pas quand la précision manque", () => {
    expect(comparePartialDates({ year: 2023 }, { year: 2023, month: 12 })).toBe(0);
    expect(comparePartialDates({ year: 2023, month: 4 }, { year: 2023, month: 4, day: 20 })).toBe(0);
  });
});

describe("checkRange", () => {
  it("signale une fin antérieure au début", () => {
    expect(checkRange({ year: 2024, month: 6 }, { year: 2024, month: 1 })).toBe("end_before_start");
  });

  it("accepte une période en cours ou cohérente", () => {
    expect(checkRange({ year: 2024 })).toBeNull();
    expect(checkRange({ year: 2023 }, { year: 2023, month: 1 })).toBeNull();
    expect(checkRange({ year: 2022, month: 9 }, { year: 2025, month: 10 })).toBeNull();
  });
});
