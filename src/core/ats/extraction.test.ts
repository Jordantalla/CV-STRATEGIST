import { describe, expect, it } from "vitest";
import {
  checkExtraction,
  expectedLinkTarget,
  isEmail,
  isPhone,
  normalize,
  type CvTextSource,
  type ExtractedPage,
} from "./extraction";

const cv: CvTextSource = {
  person: { name: "Zoé Martin", headline: "Analyste sécurité", contacts: ["zoe@example.org", "Nantes"] },
  sections: [
    { kind: "text", title: "Profil", text: "Intérêt pour la gestion des risques." },
    {
      kind: "entries",
      title: "Expérience",
      entries: [{ title: "Stagiaire", org: "Société A", place: null, period: "2024", bullets: ["Rédaction de procédures."] }],
    },
    { kind: "list", title: "Compétences", items: ["ISO 27005", "Python"] },
  ],
};

const goodText = [
  "Zoé Martin", "Analyste sécurité", "zoe@example.org · Nantes", "Profil", "Intérêt pour la gestion",
  "des risques.", "Expérience", "Stagiaire — Société A 2024", "• Rédaction de procédures.", "Compétences",
  "• ISO 27005", "• Python",
].join("\n");

const page = (text: string, links = ["mailto:zoe@example.org"]): ExtractedPage[] => [{ text, links }];

describe("checkExtraction", () => {
  it("valide un texte complet, ordonné, accentué et lié", () => {
    const r = checkExtraction(cv, page(goodText));
    expect(r.ok).toBe(true);
    expect(r.contactsOnFirstPage).toEqual({ email: true, phone: null });
  });

  it("ne prend pas un numéro de norme (ISO 27005) pour un téléphone", () => {
    // Aucun téléphone renseigné : le résultat doit être « non renseigné », pas « trouvé ».
    expect(checkExtraction(cv, page(goodText)).contactsOnFirstPage.phone).toBeNull();
  });

  it("signale des coordonnées absentes de la première page", () => {
    const withPhone: CvTextSource = { ...cv, person: { ...cv.person, contacts: ["zoe@example.org", "06 12 34 56 78"] } };
    const pages: ExtractedPage[] = [
      { text: goodText.replace("zoe@example.org · Nantes", ""), links: [] },
      { text: "zoe@example.org · 06 12 34 56 78", links: ["mailto:zoe@example.org"] },
    ];
    const r = checkExtraction(withPhone, pages);
    expect(r.contactsOnFirstPage).toEqual({ email: false, phone: false });
    expect(r.ok).toBe(false);
  });

  it("détecte un ordre de lecture incorrect (par exemple une colonne lue avant l'autre)", () => {
    const swapped = goodText.replace("Compétences\n• ISO 27005\n• Python", "")
      .replace("Profil", "Compétences\n• ISO 27005\n• Python\nProfil");
    const r = checkExtraction(cv, page(swapped));
    expect(r.ok).toBe(false);
    expect(r.outOfOrder.length + r.missing.length).toBeGreaterThan(0);
  });

  it("accepte les détails d'en-tête d'une entrée dans un autre ordre (période sur la ligne du titre)", () => {
    const twoJobs: CvTextSource = {
      ...cv,
      sections: [
        {
          kind: "entries",
          title: "Expérience",
          entries: [
            { title: "Stagiaire", org: "Société A", place: "Lyon", period: "2019 – 2020", bullets: ["Mission un."] },
            { title: "Technicien", org: "Société A", place: "Lyon", period: "2019 – 2020", bullets: ["Mission deux."] },
          ],
        },
      ],
    };
    const text = ["Zoé Martin", "Analyste sécurité", "zoe@example.org · Nantes", "Expérience",
      "Stagiaire 2019 – 2020", "Société A · Lyon", "– Mission un.",
      "Technicien 2019 – 2020", "Société A · Lyon", "– Mission deux."].join("\n");
    const r = checkExtraction(twoJobs, page(text));
    expect({ outOfOrder: r.outOfOrder, missing: r.missing }).toEqual({ outOfOrder: [], missing: [] });

    // Le titre reste le repère : des puces lues avant le titre de leur entrée restent signalées.
    const wrong = text.replace("Technicien 2019 – 2020\nSociété A · Lyon\n– Mission deux.", "– Mission deux.\nTechnicien 2019 – 2020\nSociété A · Lyon");
    expect(checkExtraction(twoJobs, page(wrong)).ok).toBe(false);
  });

  it("détecte un fragment absent (par exemple un texte rendu en image)", () => {
    const r = checkExtraction(cv, page(goodText.replace("• Python", "")));
    expect(r.missing.map((f) => f.text)).toEqual(["Python"]);
  });

  it("distingue les accents perdus", () => {
    const r = checkExtraction(cv, page(goodText.replace("Rédaction de procédures", "Redaction de procedures")));
    expect(r.accentsAltered.map((f) => f.text)).toEqual(["Rédaction de procédures."]);
    expect(r.missing).toEqual([]);
  });

  it("distingue les mots collés (espaces perdus)", () => {
    const r = checkExtraction(cv, page(goodText.replace("Intérêt pour la gestion", "Intérêtpourlagestion")));
    expect(r.spacingAltered.map((f) => f.text)).toEqual(["Intérêt pour la gestion des risques."]);
  });

  it("signale deux lignes lues collées (nom et titre)", () => {
    const r = checkExtraction(cv, page(goodText.replace("Zoé Martin\nAnalyste", "Zoé MartinAnalyste")));
    expect(r.spacingAltered.map((f) => f.text)).toEqual(["Zoé Martin", "Analyste sécurité"]);
    expect(r.ok).toBe(false);
  });

  it("signale une adresse e-mail qui n'est pas cliquable", () => {
    const r = checkExtraction(cv, page(goodText, []));
    expect(r.linksMissing).toEqual(["mailto:zoe@example.org"]);
    expect(r.ok).toBe(false);
  });

  it("accepte une décomposition Unicode différente (NFD) et les espaces insécables", () => {
    const nfd = goodText.normalize("NFD").replace("ISO 27005", "ISO\u00a027005");
    expect(checkExtraction(cv, page(nfd)).ok).toBe(true);
  });
});

describe("normalize", () => {
  it("recolle un mot composé coupé en fin de ligne", () => {
    expect(normalize("Exemple-\nLefèvre")).toBe("Exemple-Lefèvre");
  });
});

describe("expectedLinkTarget", () => {
  it("suit les règles du modèle Typst", () => {
    expect(expectedLinkTarget("camille@example.org")).toBe("mailto:camille@example.org");
    expect(expectedLinkTarget("linkedin.com/in/exemple")).toBe("https://linkedin.com/in/exemple");
    expect(expectedLinkTarget("https://exemple.org/x")).toBe("https://exemple.org/x");
    expect(expectedLinkTarget("Lyon, France")).toBeNull();
    expect(expectedLinkTarget("+33 6 00 00 00 00")).toBeNull();
    expect(expectedLinkTarget("javascript:alert(1)")).toBeNull();
  });
});

describe("isEmail / isPhone", () => {
  it("reconnaissent les formats usuels sans faux positif", () => {
    expect(isEmail("camille@example.org")).toBe(true);
    expect(isEmail("Lyon, France")).toBe(false);
    expect(isPhone("+33 6 00 00 00 00")).toBe(true);
    expect(isPhone("06.12.34.56.78")).toBe(true);
    expect(isPhone("ISO 27005")).toBe(false);
    expect(isPhone("2023 – 2024")).toBe(false);
  });
});
