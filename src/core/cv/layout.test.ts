import { describe, expect, it } from "vitest";
import { ACCENTS, contrastRatio, defaultLayout, formatPt } from "./layout";

describe("réglages de mise en page", () => {
  it("chaque couleur d'accent est lisible sur fond blanc (WCAG AA, texte normal)", () => {
    for (const a of ACCENTS) expect(contrastRatio(a.value, "#ffffff"), a.name).toBeGreaterThanOrEqual(4.5);
  });

  it("calcule le contraste comme la norme", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  it("Junior vise une page, les autres deux", () => {
    expect(defaultLayout("junior").maxPages).toBe(1);
    expect(defaultLayout("modern").maxPages).toBe(2);
    expect(formatPt(10.5)).toBe("10,5 pt");
  });
});
