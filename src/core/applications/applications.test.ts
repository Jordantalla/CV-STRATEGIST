import { describe, expect, it } from "vitest";
import type { Application } from "../../lib/ipc";
import { applyFilters, dueFollowUps, inGroup, followUpOf, withStatus, isDate, isOfferUrl, NO_FILTERS, validateApplication, type ApplicationValues } from "./applications";

const values = (v: Partial<ApplicationValues> = {}): ApplicationValues => ({
  company: "Société fictive",
  position: "Analyste SOC",
  location: "",
  contractType: "",
  offerUrl: "",
  appliedOn: "",
  offerId: "",
  cvVersionId: "",
  coverLetter: "",
  status: "to_prepare",
  notes: "",
  followUpOn: "",
  nextAction: "",
  ...v,
});

const app = (a: Partial<Application>): Application => ({
  id: "a",
  company: "Société fictive",
  position: "Analyste SOC",
  location: null,
  contractType: null,
  offerUrl: null,
  appliedOn: null,
  offerId: null,
  cvVersionId: null,
  cvLabel: null,
  cvId: null,
  coverLetter: null,
  status: "sent",
  notes: null,
  followUpOn: null,
  nextAction: null,
  history: [],
  createdAt: "",
  updatedAt: "",
  ...a,
});

describe("saisie d'une candidature", () => {
  it("entreprise et poste obligatoires ; dates et adresse contrôlées comme dans Rust", () => {
    expect(validateApplication(values({ company: " ", position: "" })).errors).toEqual({ company: "required", position: "required" });
    expect(validateApplication(values({ appliedOn: "2026-02-30", followUpOn: "2026-12-1", offerUrl: "javascript:alert(1)" })).errors).toEqual({
      appliedOn: "format",
      followUpOn: "format",
      offerUrl: "format",
    });
    expect(validateApplication(values({ appliedOn: "2024-02-29", offerUrl: "https://exemple.fr/offre" })).errors).toEqual({});
    expect(validateApplication(values({ nextAction: "é".repeat(301) })).errors).toEqual({ nextAction: "too_long" });
  });

  it("dates et adresses", () => {
    expect(["2024-02-29", "2100-12-31"].every(isDate)).toBe(true);
    expect(["2023-02-29", "1899-01-01", "2026-13-01", "22/12/2026"].some(isDate)).toBe(false);
    expect(isOfferUrl("http://exemple.fr")).toBe(true);
    for (const bad of ["file:///C:/x", "https://moi:mdp@exemple.fr", "exemple.fr", "ftp://exemple.fr"]) expect(isOfferUrl(bad), bad).toBe(false);
  });
});

describe("relances et filtres", () => {
  it("relance signalée, jamais pour une candidature close", () => {
    const day = "2026-12-22";
    expect(followUpOf(app({ followUpOn: "2026-12-20" }), day)).toBe("overdue");
    expect(followUpOf(app({ followUpOn: day }), day)).toBe("today");
    expect(followUpOf(app({ followUpOn: "2026-12-23" }), day)).toBe("later");
    expect(followUpOf(app({ followUpOn: "2026-12-20", status: "rejected" }), day)).toBe("none");
    expect(followUpOf(app({}), day)).toBe("none");
  });

  it("entreprise et poste sans casse ni accents ; statut ; dates incluses", () => {
    const list = [
      app({ id: "1", company: "Société Générale fictive", appliedOn: "2026-12-01" }),
      app({ id: "2", company: "Autre", position: "Auditeur GRC", status: "interview", appliedOn: "2026-12-15" }),
      app({ id: "3", company: "Sans date" }),
    ];
    const ids = (f: Partial<typeof NO_FILTERS>) => applyFilters(list, { ...NO_FILTERS, ...f }).map((a) => a.id);
    expect(ids({})).toEqual(["1", "2", "3"]);
    expect(ids({ company: "societe GENERALE" })).toEqual(["1"]);
    expect(ids({ position: "grc", status: "interview" })).toEqual(["2"]);
    expect(ids({ from: "2026-12-01", to: "2026-12-01" })).toEqual(["1"]);
    expect(ids({ from: "2026-12-02" })).toEqual(["2"]);
  });
});

describe("Kanban et relances à faire", () => {
  it("changer de statut garde tout le reste", () => {
    const a = app({ notes: "Note", coverLetter: "Lettre", followUpOn: "2026-12-30", cvVersionId: "v" });
    expect(withStatus(a, "interview")).toMatchObject({ status: "interview", notes: "Note", coverLetter: "Lettre", followUpOn: "2026-12-30", cvVersionId: "v" });
    expect(withStatus(a, "interview")).not.toHaveProperty("history");
  });

  it("relances dues, les plus anciennes d'abord, sans les candidatures closes", () => {
    const list = [
      app({ id: "1", followUpOn: "2026-12-22" }),
      app({ id: "2", followUpOn: "2026-12-01" }),
      app({ id: "3", followUpOn: "2026-11-01", status: "abandoned" }),
      app({ id: "4", followUpOn: "2027-01-01" }),
    ];
    expect(dueFollowUps(list, "2026-12-22").map((a) => a.id)).toEqual(["2", "1"]);
  });

  it("groupes du tableau de bord : en cours, avec entretien, à relancer", () => {
    const list = [
      app({ id: "1", status: "sent", followUpOn: "2026-12-01" }),
      app({ id: "2", status: "rejected", history: [{ status: "interview", at: "2026-12-02T10:00:00Z" }] }),
      app({ id: "3", status: "to_prepare" }),
    ];
    expect(inGroup(list, "active", "2026-12-22").map((a) => a.id)).toEqual(["1"]);
    expect(inGroup(list, "interviews", "2026-12-22").map((a) => a.id)).toEqual(["2"]);
    expect(inGroup(list, "due", "2026-12-22").map((a) => a.id)).toEqual(["1"]);
  });
});
