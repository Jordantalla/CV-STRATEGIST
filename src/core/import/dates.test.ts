import { describe, expect, it } from "vitest";
import { before, findDates, withoutDates } from "./dates";

const range = (text: string) => {
  const f = findDates(text);
  return f && { start: f.start, end: f.end, isCurrent: f.isCurrent };
};

describe("dates d'un CV importé", () => {
  it("reconnaît les périodes en français et en anglais", () => {
    expect(range("mars 2024 – août 2024")).toEqual({ start: "2024-03", end: "2024-08", isCurrent: false });
    expect(range("Févr. 2023 - Déc. 2023")).toEqual({ start: "2023-02", end: "2023-12", isCurrent: false });
    expect(range("2019 – 2020")).toEqual({ start: "2019", end: "2020", isCurrent: false });
    expect(range("09/2021 à aujourd'hui")).toEqual({ start: "2021-09", end: null, isCurrent: true });
    expect(range("Depuis janvier 2025")).toEqual({ start: "2025-01", end: null, isCurrent: true });
    expect(range("Jan 2020 – Present")).toEqual({ start: "2020-01", end: null, isCurrent: true });
    expect(range("octobre 2025 - en cours")).toEqual({ start: "2025-10", end: null, isCurrent: true });
    expect(range("de 2018 à 2021")).toEqual({ start: "2018", end: "2021", isCurrent: false });
  });

  it("une année seule est une date de fin ; pas de faux positifs", () => {
    expect(range("Master obtenu en 2025")).toEqual({ start: null, end: "2025", isCurrent: false });
    expect(range("Analyse de 1500 dossiers par an")).toBeNull();
    expect(range("ISO 27001")).toBeNull();
    expect(range("ISO 20000 et 120254 lignes")).toBeNull();
    expect(range("13/2020 – 2021")).toBeNull(); // mois impossible : rien n'est proposé
  });

  it("retire la période et les séparateurs orphelins", () => {
    const line = "Stagiaire analyste risques — Société fictive | mars 2024 – août 2024";
    expect(withoutDates(line, findDates(line)!)).toBe("Stagiaire analyste risques — Société fictive");
    const other = "Technicien support (2023 - 2024), Villeurbanne";
    expect(withoutDates(other, findDates(other)!)).toBe("Technicien support, Villeurbanne");
  });

  it("compare des dates de précision différente", () => {
    expect(before("2023", "2024-01")).toBe(true);
    expect(before("2024-08", "2024-03")).toBe(false);
    expect(before("2024", "2024-06")).toBe(false);
  });
});
