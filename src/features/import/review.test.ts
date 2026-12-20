import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { corpusParagraphs } from "../../core/import/corpus";
import { parseCv } from "../../core/import/parse";
import type { ProfileData } from "../../core/profile/gaps";
import { CONTACT_KINDS, PROFILE_TEXT_FIELDS, type Language, type Profile, type Skill } from "../../lib/ipc";
import { currentValue, initialReview, keptCount, reviewErrors, toImportInput, type ReviewState } from "./review";

const proposal = (name: string) =>
  parseCv(corpusParagraphs(readFileSync(new URL(`../../../tests/fixtures/import/${name}.txt`, import.meta.url), "utf8")));

const emptyProfile = (): Profile =>
  ({
    ...Object.fromEntries(PROFILE_TEXT_FIELDS.map((f) => [f, null])),
    contacts: Object.fromEntries(CONTACT_KINDS.map((k) => [k, null])),
  }) as unknown as Profile;

const data = (patch: Partial<ProfileData> = {}): ProfileData => ({
  profile: emptyProfile(),
  education: [],
  experiences: [],
  skills: [],
  certifications: [],
  projects: [],
  languages: [],
  ...patch,
});

describe("revue de l'import", () => {
  it("tout est proposé et coché ; la charge utile reprend l'analyse", () => {
    const state = initialReview(proposal("01-classique"), data());
    expect(keptCount(state)).toBe(2 + 2 + 6 + 2);
    expect(reviewErrors(state).size).toBe(0);
    const input = toImportInput(state);
    expect(input.profile).toMatchObject({ firstName: "Camille", lastName: "Exemple", headline: "Analyste GRC junior", field: null, contacts: { city: "Lyon", github: null } });
    expect(input.experiences[0]).toMatchObject({
      kind: "internship",
      title: "Stagiaire analyste risques",
      startDate: "2025-02",
      endDate: "2025-07",
      items: [{ kind: "mission", text: expect.stringMatching(/^Participation/) as string }, { kind: "mission", text: expect.stringMatching(/^Mise à jour/) as string }],
    });
    expect(input.skills.every((s) => s.evidence.length === 0)).toBe(true);
  });

  it("un élément décoché n'est ni contrôlé ni envoyé", () => {
    const state = initialReview(proposal("04-etudiant"), data());
    const [, second] = state.education;
    // La deuxième formation n'a pas d'établissement reconnu ? On le vide pour simuler un champ obligatoire manquant.
    const broken: ReviewState = { ...state, education: state.education.map((e) => (e === second ? { ...e, data: { ...e.data, institution: "" } } : e)) };
    expect([...reviewErrors(broken).values()]).toEqual([{ institution: "Indiquez l'établissement (école, université, organisme)." }]);
    const dropped: ReviewState = { ...broken, education: broken.education.map((e) => (e === broken.education[1] ? { ...e, keep: false } : e)) };
    expect(reviewErrors(dropped).size).toBe(0);
    expect(toImportInput(dropped).education).toHaveLength(1);
  });

  it("dates saisies : format, mois sans année, fin avant début, poste en cours", () => {
    const state = initialReview(proposal("10-incoherences"), data());
    const [first, second] = state.experiences;
    // Fin avant début repérée par l'analyse : bloquante tant qu'elle n'est pas corrigée.
    expect(reviewErrors(state).get(first?.key ?? "")).toEqual({ endDate: "La date de fin précède la date de début : corrigez l'une des deux." });
    const edited: ReviewState = {
      ...state,
      experiences: state.experiences.map((e) =>
        e === first ? { ...e, dates: { startDate: { month: "", year: "2022" }, endDate: { month: "03", year: "" } } } : e === second ? { ...e, dates: { ...e.dates, startDate: { month: "", year: "27" } } } : e,
      ),
    };
    expect(reviewErrors(edited).get(first?.key ?? "")).toEqual({ endDate: "Indiquez l'année de ce mois." });
    expect(reviewErrors(edited).get(second?.key ?? "")).toEqual({ startDate: "Date non valide : l'année s'écrit avec 4 chiffres (exemple : 2023)." });
  });

  it("éléments détaillés : une ligne par élément, lignes vides ignorées, type d'origine conservé", () => {
    const state = initialReview(proposal("01-classique"), data());
    const first = state.experiences[0];
    const edited: ReviewState = { ...state, experiences: state.experiences.map((e) => (e === first ? { ...e, itemsText: "Première mission\n\n  Deuxième  \nTroisième" } : e)) };
    expect(toImportInput(edited).experiences[0]?.items).toEqual([
      { kind: "mission", text: "Première mission" },
      { kind: "mission", text: "Deuxième" },
      { kind: "mission", text: "Troisième" },
    ]);
  });

  it("une compétence ou une langue déjà présente n'est pas proposée ; l'identité existante est signalée", () => {
    const current = data({
      skills: [{ name: "sql" } as Skill],
      languages: [{ name: "ANGLAIS" } as Language],
      profile: { ...emptyProfile(), firstName: "Camille", contacts: { ...emptyProfile().contacts, email: "ancienne@example.org" } },
    });
    const state = initialReview(proposal("01-classique"), current);
    expect(state.skills.find((s) => s.data.name === "SQL")).toMatchObject({ duplicate: true, keep: false });
    expect(state.languages.find((l) => l.data.name === "Anglais")).toMatchObject({ duplicate: true, keep: false });
    expect(toImportInput(state).skills.map((s) => s.name)).not.toContain("SQL");
    expect(currentValue(current, "email")).toBe("ancienne@example.org");
    expect(currentValue(current, "lastName")).toBeNull();
  });

  it("CV importé deux fois : expériences, formations, certifications déjà présentes décochées", () => {
    const first = toImportInput(initialReview(proposal("05-titres-word"), data()));
    const current = data({
      experiences: first.experiences.slice(0, 1) as unknown as ProfileData["experiences"],
      education: first.education as unknown as ProfileData["education"],
      certifications: first.certifications.slice(0, 1) as unknown as ProfileData["certifications"],
    });
    const again = initialReview(proposal("05-titres-word"), current);
    expect(again.experiences.map((e) => [e.keep, e.alreadyThere ?? false])).toEqual([[false, true], [true, false]]);
    expect(again.education.every((e) => !e.keep)).toBe(true);
    expect(again.certifications.map((c) => c.keep)).toEqual([false, true]);
    expect(toImportInput(again).experiences.map((e) => e.title)).toEqual(["Analyste fonctionnel"]);
  });

  it("identité vide : aucun profil envoyé", () => {
    const state = initialReview(proposal("01-classique"), data());
    const blank: ReviewState = { ...state, identity: Object.fromEntries(Object.keys(state.identity).map((k) => [k, " "])) as ReviewState["identity"] };
    expect(toImportInput(blank).profile).toBeNull();
  });
});
