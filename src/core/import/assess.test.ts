import { describe, expect, it } from "vitest";
import { assessText, paragraphsFromLines } from "./assess";

describe("assessText", () => {
  it("signale un document sans texte (scanné)", () => {
    expect(assessText(["", "  \n "], 2)).toEqual(["no_text"]);
  });
  it("signale un document avec très peu de texte par page", () => {
    expect(assessText(["Camille Exemple — Analyste GRC junior — Lyon, France — CV"], 1)).toEqual(["little_text"]);
  });
  it("accepte un CV ordinaire", () => {
    expect(assessText(["Expérience ".repeat(60)], 1)).toEqual([]);
  });
});

describe("paragraphsFromLines", () => {
  it("ignore les lignes vides", () => {
    expect(paragraphsFromLines("Nom\n\n  \nTitre  \n").map((p) => p.text)).toEqual(["Nom", "Titre"]);
  });
});
