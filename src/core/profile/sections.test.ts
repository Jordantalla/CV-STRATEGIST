import { describe, expect, it } from "vitest";
import { EMPTY_DATE } from "./dates";
import { levelOutrunsMastery, validateCertification, validateLanguage, validateProject, validateSkill } from "./sections";

describe("validateSkill", () => {
  const base = { name: "Python", category: "technical", declaredLevel: "", masteryStatus: "project", usageContext: "" };
  it("nom, catégorie et statut de maîtrise obligatoires ; niveau facultatif", () => {
    expect(validateSkill(base).errors).toEqual({});
    expect(validateSkill({ ...base, name: " ", category: "", masteryStatus: "" }).errors).toEqual({
      name: "required",
      category: "required",
      masteryStatus: "required",
    });
    expect(validateSkill({ ...base, usageContext: "x".repeat(501) }).errors).toEqual({ usageContext: "too_long" });
  });
});

describe("validateCertification", () => {
  const base = { name: "Certification", issuer: "", date: EMPTY_DATE, duration: "", credentialId: "", verificationUrl: "", status: "obtained" };
  it("statut obligatoire, date et lien vérifiés", () => {
    expect(validateCertification(base)).toEqual({ errors: {}, date: null });
    expect(validateCertification({ ...base, date: { month: "06", year: "2025" } }).date).toBe("2025-06");
    expect(
      validateCertification({ ...base, status: "", verificationUrl: "javascript:alert(1)", date: { month: "", year: "25" } }).errors,
    ).toEqual({ status: "required", verificationUrl: "scheme", date: "format" });
  });
});

describe("validateProject", () => {
  const base = {
    name: "Projet",
    kind: "personal",
    status: "",
    goal: "",
    context: "",
    description: "",
    technologies: "",
    contributions: "",
    results: "",
    repoUrl: "",
    demoUrl: "",
  };
  it("nom et type obligatoires, liens http(s) seulement", () => {
    expect(validateProject(base).errors).toEqual({});
    expect(validateProject({ ...base, name: "", kind: "", repoUrl: "file:///C:/x", demoUrl: "pas un lien" }).errors).toEqual({
      name: "required",
      kind: "required",
      repoUrl: "scheme",
      demoUrl: "format",
    });
  });
});

describe("validateLanguage", () => {
  it("nom obligatoire", () => {
    const base = { name: "Anglais", overallLevel: "B2", listening: "", speaking: "", reading: "", writing: "", certification: "" };
    expect(validateLanguage(base).errors).toEqual({});
    expect(validateLanguage({ ...base, name: "" }).errors).toEqual({ name: "required" });
  });
});

describe("levelOutrunsMastery", () => {
  it("signale un niveau élevé sans pratique", () => {
    expect(levelOutrunsMastery("expert", "theoretical")).toBe(true);
    expect(levelOutrunsMastery("advanced", "learning")).toBe(true);
    expect(levelOutrunsMastery("advanced", "professional")).toBe(false);
    expect(levelOutrunsMastery("beginner", "theoretical")).toBe(false);
    expect(levelOutrunsMastery("", "theoretical")).toBe(false);
  });
});
