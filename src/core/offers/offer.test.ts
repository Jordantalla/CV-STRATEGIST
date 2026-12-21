import { describe, expect, it } from "vitest";
import { OFFER_LIMITS, textFromParagraphs, validateOffer, wordCount, type OfferValues } from "./offer";

const values = (patch: Partial<OfferValues> = {}): OfferValues => ({
  title: "Analyste GRC",
  company: "",
  location: "",
  contractType: "",
  experienceLevel: "",
  targetId: "",
  text: "Missions fictives",
  ...patch,
});

describe("validateOffer", () => {
  it("demande l'intitulé et le texte, rien d'autre", () => {
    expect(validateOffer(values()).errors).toEqual({});
    expect(validateOffer(values({ title: "  ", text: "\n" })).errors).toEqual({ title: "required", text: "required" });
  });

  it("compte les caractères comme le processus natif", () => {
    expect(validateOffer(values({ text: "é".repeat(OFFER_LIMITS.text) })).errors).toEqual({});
    expect(validateOffer(values({ title: "🙂".repeat(OFFER_LIMITS.title) })).errors).toEqual({});
    expect(validateOffer(values({ text: "x".repeat(OFFER_LIMITS.text + 1), company: "x".repeat(121) })).errors).toEqual({
      text: "too_long",
      company: "too_long",
    });
  });
});

describe("textFromParagraphs", () => {
  it("garde les titres, les listes et tout le texte", () => {
    const p = (text: string, heading: number | null = null, listItem = false) => ({ text, heading, listItem });
    expect(
      textFromParagraphs([
        p("Analyste GRC", 1),
        p("Société fictive"),
        p("Missions", 2),
        p("Suivre les risques", null, true),
        p("- Auditer", null, true),
        p("  "),
      ]),
    ).toBe("Analyste GRC\nSociété fictive\n\nMissions\n• Suivre les risques\n- Auditer");
  });
});

describe("wordCount", () => {
  it("compte les mots français", () => {
    expect(wordCount("L'analyste gère aujourd'hui 3 porte-documents.")).toBe(5);
    expect(wordCount(" — ")).toBe(0);
  });
});
