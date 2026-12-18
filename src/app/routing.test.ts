import { describe, expect, it } from "vitest";
import { DEFAULT_ROUTE, hrefOf, resolveHash, ROUTE_IDS } from "./routing";

describe("resolveHash", () => {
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

  it("tronque une adresse anormalement longue", () => {
    const r = resolveHash(`#/${"a".repeat(500)}`);
    expect(r.kind === "not-found" && r.path.length).toBe(80);
  });

  it("la page par défaut existe", () => {
    expect(ROUTE_IDS).toContain(DEFAULT_ROUTE);
  });
});
