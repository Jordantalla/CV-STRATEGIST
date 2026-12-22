import { describe, expect, it } from "vitest";
import { applicationsHref, cvHref, versionHref, DEFAULT_ROUTE, hrefOf, matchHref, targetedHref, offerHref, resolveHash, ROUTE_IDS } from "./routing";

describe("resolveHash", () => {
  it("ouvre les candidatures filtrées depuis le tableau de bord (L31)", () => {
    for (const group of ["active", "interviews", "due"] as const) expect(resolveHash(applicationsHref(group))).toEqual({ kind: "applications", group });
    expect(applicationsHref("due")).toBe("#/candidatures/a-relancer");
    expect(resolveHash("#/candidatures/autre").kind).toBe("not-found");
  });

  it("mène à la page par défaut quand l'adresse est vide", () => {
    for (const hash of ["", "#", "#/", "#//"]) expect(resolveHash(hash)).toEqual({ kind: "default" });
  });

  it("reconnaît chaque page, avec ou sans barre finale, sans tenir compte de la casse", () => {
    for (const id of ROUTE_IDS) {
      expect(resolveHash(hrefOf(id))).toEqual({ kind: "page", id });
      expect(resolveHash(`${hrefOf(id)}/`)).toEqual({ kind: "page", id });
      expect(resolveHash(hrefOf(id).toUpperCase())).toEqual({ kind: "page", id });
    }
  });

  it("signale une adresse inconnue au lieu d'afficher une page vide", () => {
    expect(resolveHash("#/inconnue")).toEqual({ kind: "not-found", path: "inconnue" });
    expect(resolveHash("#/objectifs/42")).toEqual({ kind: "not-found", path: "objectifs/42" });
  });

  it("reconnaît l'adresse d'un CV, et seulement avec un identifiant valide", () => {
    const id = "01937a2b-3c4d-7e8f-9a0b-1c2d3e4f5a6b";
    expect(resolveHash(cvHref(id))).toEqual({ kind: "cv", id });
    expect(resolveHash(`#/CV/${id.toUpperCase()}/`)).toEqual({ kind: "cv", id });
    expect(resolveHash(offerHref(id))).toEqual({ kind: "offer", id });
    expect(resolveHash(matchHref(id))).toEqual({ kind: "match", id });
    expect(resolveHash(targetedHref(id))).toEqual({ kind: "targeted", id });
    expect(resolveHash(`#/cv/${id}/cv`)).toMatchObject({ kind: "not-found" });
    expect(resolveHash(`#/cv/${id}/correspondance`).kind).toBe("not-found");
    expect(resolveHash("#/offres/42").kind).toBe("not-found");
    expect(resolveHash("#/cv/42").kind).toBe("not-found");
    expect(resolveHash(`#/cv/${id}/x`).kind).toBe("not-found");
    expect(resolveHash(versionHref(id, id))).toEqual({ kind: "cv", id, versionId: id });
    expect(resolveHash(`#/cv/${id}/versions/42`).kind).toBe("not-found");
  });

  it("tronque une adresse anormalement longue", () => {
    const r = resolveHash(`#/${"a".repeat(500)}`);
    expect(r.kind === "not-found" && r.path.length).toBe(80);
  });

  it("la page par défaut existe", () => {
    expect(ROUTE_IDS).toContain(DEFAULT_ROUTE);
  });
});
