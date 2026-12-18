import { describe, expect, it } from "vitest";
import { EMPTY_DATE } from "./dates";
import { validateEducation, validateExperience, type EducationValues, type ExperienceValues } from "./history";

const education = (over: Partial<EducationValues> = {}): EducationValues => ({
  institution: "École fictive",
  degree: "",
  specialty: "",
  status: "obtained",
  start: EMPTY_DATE,
  end: EMPTY_DATE,
  location: "",
  description: "",
  ...over,
});

const experience = (over: Partial<ExperienceValues> = {}): ExperienceValues => ({
  kind: "job",
  title: "Technicien",
  organization: "",
  contractType: "",
  start: EMPTY_DATE,
  end: EMPTY_DATE,
  isCurrent: false,
  location: "",
  tools: "",
  items: [],
  ...over,
});

describe("validateEducation", () => {
  it("minimum : établissement et statut", () => {
    expect(validateEducation(education()).errors).toEqual({});
    expect(validateEducation(education({ institution: " ", status: "" })).errors).toEqual({
      institution: "required",
      status: "required",
    });
  });

  it("dates converties et vérifiées", () => {
    const ok = validateEducation(education({ start: { month: "09", year: "2023" }, end: { month: "", year: "2025" } }));
    expect(ok).toMatchObject({ errors: {}, startDate: "2023-09", endDate: "2025" });
    const reversed = validateEducation(education({ start: { month: "", year: "2025" }, end: { month: "", year: "2023" } }));
    expect(reversed.errors).toEqual({ endDate: "before_start" });
    const bad = validateEducation(education({ start: { month: "", year: "23" }, end: { month: "05", year: "" } }));
    expect(bad.errors).toEqual({ startDate: "format", endDate: "month_without_year" });
  });

  it("longueurs en caractères", () => {
    expect(validateEducation(education({ description: "é".repeat(2001) })).errors).toEqual({ description: "too_long" });
  });
});

describe("validateExperience", () => {
  it("minimum : type et intitulé", () => {
    expect(validateExperience(experience()).errors).toEqual({});
    expect(validateExperience(experience({ kind: "", title: "" })).errors).toEqual({ kind: "required", title: "required" });
  });

  it("en cours : pas de date de fin", () => {
    const v = validateExperience(experience({ isCurrent: true, end: { month: "", year: "2024" } }));
    expect(v.errors).toEqual({ endDate: "current" });
    expect(validateExperience(experience({ isCurrent: true, start: { month: "02", year: "2024" } })).errors).toEqual({});
  });

  it("chaque élément vide ou trop long est signalé à sa ligne", () => {
    const v = validateExperience(
      experience({
        items: [
          { key: "a", kind: "mission", text: "Mission" },
          { key: "b", kind: "result", text: "  " },
          { key: "c", kind: "result", text: "x".repeat(501) },
        ],
      }),
    );
    expect(v.itemErrors).toEqual({ b: "required", c: "too_long" });
  });
});
