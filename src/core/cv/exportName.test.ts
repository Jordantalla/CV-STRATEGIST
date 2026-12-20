import { describe, expect, it } from "vitest";
import { exportStem } from "./exportName";

describe("nom proposé à l'export", () => {
  it("nom, titre du CV et version affichée", () => {
    expect(exportStem("Camille Exemple", "CV Analyste GRC — Stage")).toBe("Camille Exemple - CV Analyste GRC — Stage");
    expect(exportStem("Camille Exemple", "CV Analyste GRC", "Envoyée à Société fictive")).toBe(
      "Camille Exemple - CV Analyste GRC (Envoyée à Société fictive)",
    );
  });

  it("sans doublon ni partie vide", () => {
    expect(exportStem("Camille Exemple", "camille exemple")).toBe("Camille Exemple");
    expect(exportStem(" ", " CV ")).toBe("CV");
    expect(exportStem("", "", "  ")).toBe("CV");
  });
});
