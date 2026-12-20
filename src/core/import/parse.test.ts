import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { corpusParagraphs } from "./corpus";
import { headingOf, parseCv } from "./parse";

const load = (name: string) =>
  parseCv(corpusParagraphs(readFileSync(new URL(`../../../tests/fixtures/import/${name}.txt`, import.meta.url), "utf8")));

/** Résumé d'une expérience : type, intitulé, organisation, début, fin, en cours, nombre d'éléments. */
const exp = (p: ReturnType<typeof load>) =>
  p.experiences.map((e) => [e.data.kind, e.data.title, e.data.organization, e.data.startDate, e.data.endDate, e.data.isCurrent, e.data.items.length]);
const edu = (p: ReturnType<typeof load>) => p.education.map((e) => [e.data.degree, e.data.institution, e.data.startDate, e.data.endDate, e.data.status]);
const langs = (p: ReturnType<typeof load>) => p.languages.map((l) => `${l.data.name}:${l.data.overallLevel}`);

describe("analyse d'un CV importé — corpus de 11 CV fictifs", () => {
  it("01 classique : identité, rubriques en capitales, périodes « Titre — Organisation | dates »", () => {
    const p = load("01-classique");
    expect(p.identity).toMatchObject({
      firstName: "Camille",
      lastName: "Exemple",
      headline: "Analyste GRC junior",
      contacts: { email: "camille.exemple@example.org", phone: "+33 6 00 00 00 01", linkedin: "linkedin.com/in/camille-exemple", city: "Lyon", country: "France" },
      checks: [],
    });
    expect(p.identity.careerSummary).toMatch(/^Diplômée d'un master/);
    expect(exp(p)).toEqual([
      ["internship", "Stagiaire analyste risques", "Société fictive Alpha", "2025-02", "2025-07", false, 2],
      ["job", "Technicien support", "Société fictive Béta", "2023", "2024", false, 1],
    ]);
    expect(edu(p)).toEqual([
      ["Master Management des systèmes d'information", "École fictive de management", "2023", "2025", "obtained"],
      ["Licence Informatique", "Université fictive de Lyon", "2020", "2023", "obtained"],
    ]);
    expect(p.skills.map((s) => `${s.data.name}/${s.data.category}`)).toEqual([
      "ISO 27001/business", "EBIOS RM/business", "analyse de risques/business", "Excel/it", "Power BI/it", "SQL/it",
    ]);
    // Citée dans une expérience : pratiquée en entreprise.
    expect(p.skills.find((s) => s.data.name === "analyse de risques")?.data.masteryStatus).toBe("professional");
    expect(langs(p)).toEqual(["Anglais:B2", "Espagnol:A2"]);
    expect(p.unclassified).toEqual([]);
  });

  it("02 période seule sur sa ligne, avant l'intitulé ; lieu après l'organisation ; téléphone national", () => {
    const p = load("02-dates-en-tete");
    expect(p.identity.contacts.phone).toBe("06 00 00 00 02");
    expect(exp(p)).toEqual([
      ["job", "Administrateur systèmes", "Entreprise fictive Gamma", "2021", "2024", false, 2],
      ["job", "Technicien informatique", "Collectivité fictive Delta", "2019", "2021", false, 1],
    ]);
    expect(p.experiences[0]?.data.location).toBe("Grenoble");
    expect(edu(p)).toEqual([["BTS Services informatiques aux organisations", "Lycée fictif Jean Exemple", null, "2019", "obtained"]]);
    expect(p.skills).toHaveLength(5);
  });

  it("03 en anglais : « at », « Present », langue maternelle", () => {
    const p = load("03-anglais");
    expect(p.identity).toMatchObject({ firstName: "Alex", headline: "Software Engineer", contacts: { github: "github.com/alex-sample" } });
    expect(exp(p)).toEqual([
      ["job", "Software Engineer", "Fictive Corp", "2020-01", null, true, 2],
      ["job", "Junior Developer", "Example Labs", "2018-09", "2019-12", false, 1],
    ]);
    expect(edu(p)).toEqual([["BSc Computer Science", "University of Example", "2015", "2018", "obtained"]]);
    expect(langs(p)).toEqual(["English:native", "French:B1"]);
  });

  it("04 étudiant : formation en cours, projets académiques, rubrique ignorée", () => {
    const p = load("04-etudiant");
    expect(edu(p)).toEqual([
      ["Master Cybersécurité", "Université fictive de Bordeaux", "2024-10", null, "in_progress"],
      ["Licence Réseaux et télécommunications", "IUT fictif", "2021", "2024", "obtained"],
    ]);
    expect(p.projects.map((x) => [x.data.name, x.data.kind, x.data.technologies])).toEqual([
      ["Plateforme de détection d'intrusions", "academic", "Suricata, Python, Elastic"],
      ["Application de gestion de bibliothèque", "academic", null],
    ]);
    expect(p.skills.filter((s) => s.data.category === "behavioral").map((s) => s.data.name)).toEqual(["rigueur", "travail en équipe"]);
    expect(p.ignored).toEqual([{ title: "CENTRES D'INTÉRÊT", lines: ["Escalade, photographie"] }]);
    expect(p.identity.contacts.city).toBe("Bordeaux");
  });

  it("05 titres Word stylés ; certifications avec organisme, année, « en cours »", () => {
    const p = load("05-titres-word");
    expect(p.sections.map((s) => s.rubric)).toEqual(["experience", "education", "certifications"]);
    expect(exp(p)[0]).toEqual(["job", "Chef de projet", "Société fictive Epsilon", "2022-03", null, true, 2]);
    expect(p.certifications.map((c) => [c.data.name, c.data.issuer, c.data.date, c.data.status])).toEqual([
      ["PRINCE2 Foundation", "Organisme fictif", "2021", "obtained"],
      ["PMP", null, null, "in_progress"],
    ]);
  });

  it("06 colonne latérale lue en premier : coordonnées, langues, nom retrouvé et signalé", () => {
    const p = load("06-colonne-laterale");
    expect(p.identity).toMatchObject({ firstName: "Sofia", lastName: "Test", headline: "Comptable", contacts: { city: "Marseille" } });
    expect(p.identity.checks).toEqual(["Nom trouvé hors de l'en-tête : à vérifier."]);
    expect(langs(p)).toEqual(["Italien:native", "Anglais:C1"]);
    expect(p.unclassified).toEqual([]);
  });

  it("07 sans puces : les phrases sous un en-tête sont des éléments détaillés", () => {
    const p = load("07-sans-puces");
    expect(exp(p)).toEqual([
      ["job", "Développeur front-end", "Agence fictive Thêta", "2022", "2024", false, 2],
      ["internship", "Développeur stagiaire", "Start-up fictive Iota", "2021", "2021", false, 1],
    ]);
    expect(p.education[0]?.data).toMatchObject({ degree: "Titre professionnel Développeur web", institution: "Organisme fictif de formation", endDate: "2021" });
  });

  it("08 reconversion : « depuis », mois numériques, bénévolat, indépendante, chevauchement signalé", () => {
    const p = load("08-reconversion");
    expect(p.identity).toMatchObject({ firstName: "Léa", lastName: "Prototype" });
    expect(exp(p)).toEqual([
      ["freelance", "Consultante conformité indépendante", null, "2023-03", null, true, 1],
      ["job", "Juriste", "Cabinet fictif Kappa", "2019-09", "2023-06", false, 1],
      ["volunteer", "Chargée de mission", "Association fictive Lambda", "2021", "2022", false, 1],
      ["job", "Assistante juridique", "Société fictive Mu", "2020", "2022", false, 1],
    ]);
    expect(p.experiences[0]?.checks).toEqual(["Organisation introuvable."]);
    expect(p.experiences[1]?.checks).toEqual(["Période qui chevauche « Assistante juridique »."]);
    expect(p.ignored.map((i) => i.title)).toEqual(["LOISIRS"]);
  });

  it("09 certifications prévues et en cours ; plusieurs langues sur une ligne ; site web", () => {
    const p = load("09-certifs-langues");
    expect(p.identity.contacts.portfolio).toBe("www.yanis-demo.example");
    expect(p.certifications.map((c) => [c.data.name, c.data.date, c.data.status])).toEqual([
      ["CompTIA Security+", "2023", "obtained"],
      ["Certification fictive d'analyse forensique", null, "in_progress"],
      ["OSCP", "2026", "planned"],
    ]);
    expect(langs(p)).toEqual(["Anglais:C1", "Espagnol:A2", "Français:native"]);
    expect(p.languages[1]?.checks).toEqual(["Niveau déduit du texte : à confirmer."]);
  });

  it("10 incohérences : fin avant début, début dans le futur", () => {
    const p = load("10-incoherences");
    expect(p.experiences.map((e) => e.checks)).toEqual([["La date de fin précède la date de début."], ["La date de début est dans le futur."]]);
    expect(p.skills.map((s) => s.data.name)).toEqual(["SQL", "Tableau", "Python", "Power BI"]);
    expect(p.skills[0]?.checks).toEqual(["Catégorie à confirmer."]);
  });

  it("11 NOM en capitales avant le prénom ; objectif ; alternance", () => {
    const p = load("11-nom-en-capitales");
    expect(p.identity).toMatchObject({ firstName: "Jeanne", lastName: "Martin-Exemple", headline: "Assistante RSSI" });
    expect(p.identity.careerObjective).toMatch(/^Rejoindre une équipe sécurité/);
    expect(exp(p)).toEqual([["apprenticeship", "Alternante sécurité de l'information", "Groupe fictif Xi", "2023-09", "2025-08", false, 1]]);
  });
});

describe("cas particuliers", () => {
  it("titres de rubriques : variantes, casse, ponctuation ; pas de faux titre", () => {
    expect(headingOf("Expériences professionnelles :")).toBe("experience");
    expect(headingOf("COMPÉTENCES NUMÉRIQUES")).toBe("skills");
    expect(headingOf("Compétences numériques", true)).toBe("skills");
    expect(headingOf("Compétences numériques")).toBeNull();
    expect(headingOf("Formation continue en gestion de projet agile et pilotage")).toBeNull();
  });

  it("rien n'est perdu : un document sans rubrique reconnue garde ses lignes", () => {
    const p = parseCv([
      { text: "Document fictif sans structure", heading: null, listItem: false },
      { text: "Une ligne quelconque", heading: null, listItem: false },
    ]);
    expect(p.identity.checks).toContain("Nom introuvable : à compléter.");
    expect([p.identity.headline, ...p.unclassified]).toEqual(["Document fictif sans structure", "Une ligne quelconque"]);
  });

  it("les textes trop longs sont raccourcis et signalés ; 30 éléments au plus", () => {
    const bullets = Array.from({ length: 32 }, (_, i) => ({ text: `Élément fictif ${i + 1}`, heading: null, listItem: true }));
    const p = parseCv([
      { text: "Expérience", heading: 2, listItem: false },
      { text: `${"Intitulé très long ".repeat(10)}— Société fictive | 2020 – 2021`, heading: null, listItem: false },
      ...bullets,
    ]);
    const e = p.experiences[0];
    expect([...(e?.data.title ?? "")].length).toBe(150);
    expect(e?.data.items).toHaveLength(30);
    expect(e?.checks).toEqual(["Plus de 30 éléments détaillés : seuls les 30 premiers sont repris.", "Intitulé raccourci à 150 caractères."]);
  });
});
