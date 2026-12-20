/**
 * Modèle de l'écran de revue de l'import (L11, D-026) : propositions de
 * l'analyse rendues modifiables, contrôles avant enregistrement, et charge
 * utile de `profile_import_save`. Fonctions pures, testées à part.
 *
 * Règles : rien n'est importé sans être coché ; l'identité ne remplace jamais
 * une valeur déjà présente dans le profil ; une compétence ou une langue déjà
 * présente n'est pas proposée par défaut (le serveur l'ignorerait).
 */
import type { ImportProposal, Proposal } from "../../core/import/parse";
import type { ProfileData } from "../../core/profile/gaps";
import { fromParts, rangeOk, toParts, type DateParts } from "../../core/profile/dates";
import { fold } from "../../core/import/dates";
import {
  CONTACT_KINDS,
  PROFILE_TEXT_FIELDS,
  type CertificationInput,
  type ContactKind,
  type EducationInput,
  type ExperienceInput,
  type LanguageInput,
  type ProfileImportInput,
  type ProfileInput,
  type ProjectInput,
  type SkillInput,
} from "../../lib/ipc";

export const IDENTITY_FIELDS = ["firstName", "lastName", "headline", "careerSummary", "careerObjective"] as const;
export type IdentityField = (typeof IDENTITY_FIELDS)[number] | ContactKind;

export const IDENTITY_LABEL: Record<IdentityField, string> = {
  firstName: "Prénom",
  lastName: "Nom",
  headline: "Intitulé professionnel",
  careerSummary: "Résumé de carrière",
  careerObjective: "Objectif professionnel",
  email: "Adresse e-mail",
  phone: "Téléphone",
  city: "Ville",
  country: "Pays",
  linkedin: "LinkedIn",
  github: "GitHub",
  portfolio: "Portfolio",
  website: "Site web",
};

export type DateKey = "startDate" | "endDate" | "date";

export interface ReviewItem<T> {
  key: string;
  keep: boolean;
  data: T;
  /** Dates en cours de saisie (mois + année), converties à l'enregistrement. */
  dates: Partial<Record<DateKey, DateParts>>;
  /** Éléments détaillés d'une expérience, une ligne par élément. */
  itemsText?: string;
  checks: string[];
  source: string[];
  /** Déjà présente dans le profil (compétence, langue) : ne sera pas ajoutée. */
  duplicate?: boolean;
  /** Entrée semblable déjà dans le profil (même intitulé…) : décochée par défaut, importable si voulu. */
  alreadyThere?: boolean;
}

export interface ReviewState {
  identity: Record<IdentityField, string>;
  identityChecks: string[];
  experiences: ReviewItem<ExperienceInput>[];
  education: ReviewItem<EducationInput>[];
  certifications: ReviewItem<CertificationInput>[];
  projects: ReviewItem<ProjectInput>[];
  skills: ReviewItem<SkillInput>[];
  languages: ReviewItem<LanguageInput>[];
}

export type ListKey = Exclude<keyof ReviewState, "identity" | "identityChecks">;
export const LISTS: ListKey[] = ["experiences", "education", "certifications", "projects", "skills", "languages"];

function item<T extends object>(p: Proposal<T>, dateKeys: DateKey[], extra: Partial<ReviewItem<T>> = {}): ReviewItem<T> {
  const dates: Partial<Record<DateKey, DateParts>> = {};
  for (const k of dateKeys) dates[k] = toParts(((p.data as Record<string, unknown>)[k] as string | null | undefined) ?? null);
  return { key: p.key, keep: true, data: p.data, dates, checks: p.checks, source: p.source, ...extra };
}

/** État initial de la revue à partir de l'analyse et du profil actuel. */
export function initialReview(proposal: ImportProposal, current: ProfileData): ReviewState {
  const id = proposal.identity;
  const identity = Object.fromEntries([...IDENTITY_FIELDS, ...CONTACT_KINDS].map((f) => [f, ""])) as Record<IdentityField, string>;
  for (const f of IDENTITY_FIELDS) identity[f] = id[f] ?? "";
  for (const k of CONTACT_KINDS) identity[k] = id.contacts[k] ?? "";
  const skillNames = new Set(current.skills.map((s) => fold(s.name)));
  const languageNames = new Set(current.languages.map((l) => fold(l.name)));
  const dup = (names: Set<string>, name: string) => (names.has(fold(name)) ? { duplicate: true, keep: false } : {});
  // Entrée probablement déjà présente (CV importé deux fois) : décochée et signalée, mais importable.
  const sig = (...parts: (string | null | undefined)[]) => parts.map((x) => fold(x ?? "").trim()).join("|");
  const seen = {
    experiences: new Set(current.experiences.map((e) => sig(e.title, e.organization, e.startDate))),
    education: new Set(current.education.map((e) => sig(e.degree, e.institution))),
    certifications: new Set(current.certifications.map((c) => sig(c.name))),
    projects: new Set(current.projects.map((x) => sig(x.name))),
  };
  const already = (set: Set<string>, key: string) => (set.has(key) ? { keep: false, alreadyThere: true } : {});
  return {
    identity,
    identityChecks: id.checks,
    experiences: proposal.experiences.map((p) =>
      item(p, ["startDate", "endDate"], { itemsText: p.data.items.map((i) => i.text).join("\n"), ...already(seen.experiences, sig(p.data.title, p.data.organization, p.data.startDate)) }),
    ),
    education: proposal.education.map((p) => item(p, ["startDate", "endDate"], already(seen.education, sig(p.data.degree, p.data.institution)))),
    certifications: proposal.certifications.map((p) => item(p, ["date"], already(seen.certifications, sig(p.data.name)))),
    projects: proposal.projects.map((p) => item(p, [], already(seen.projects, sig(p.data.name)))),
    skills: proposal.skills.map((p) => item(p, [], dup(skillNames, p.data.name))),
    languages: proposal.languages.map((p) => item(p, [], dup(languageNames, p.data.name))),
  };
}

/** Valeur déjà présente dans le profil pour un champ d'identité (elle sera conservée). */
export function currentValue(current: ProfileData, field: IdentityField): string | null {
  const p = current.profile;
  const value = (CONTACT_KINDS as readonly string[]).includes(field) ? p.contacts[field as ContactKind] : p[field as (typeof IDENTITY_FIELDS)[number]];
  return value && value.trim() !== "" ? value : null;
}

// --- Contrôles ---------------------------------------------------------------------

export type Errors = Record<string, string>;

const DATE_MESSAGE: Record<string, string> = {
  format: "Date non valide : l'année s'écrit avec 4 chiffres (exemple : 2023).",
  month_without_year: "Indiquez l'année de ce mois.",
};

const required = (errors: Errors, field: string, value: string | null | undefined, message: string) => {
  if (!value || value.trim() === "") errors[field] = message;
};

function datesOf(it: ReviewItem<unknown>, errors: Errors): Partial<Record<DateKey, string | null>> {
  const out: Partial<Record<DateKey, string | null>> = {};
  for (const [k, parts] of Object.entries(it.dates) as [DateKey, DateParts][]) {
    const r = fromParts(parts);
    if ("code" in r) errors[k] = DATE_MESSAGE[r.code] ?? DATE_MESSAGE.format ?? "";
    else out[k] = r.iso;
  }
  if (!errors.startDate && !errors.endDate && !rangeOk(out.startDate ?? null, out.endDate ?? null)) {
    errors.endDate = "La date de fin précède la date de début : corrigez l'une des deux.";
  }
  return out;
}

const lines = (text: string | undefined) => (text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

/** Erreurs d'un élément coché (clé du champ → message). Un élément décoché n'est pas contrôlé. */
export function itemErrors(list: ListKey, it: ReviewItem<unknown>): Errors {
  const errors: Errors = {};
  if (!it.keep) return errors;
  datesOf(it, errors);
  switch (list) {
    case "experiences": {
      const d = it.data as ExperienceInput;
      required(errors, "title", d.title, "Indiquez l'intitulé du poste.");
      if ([...d.title].length > 150) errors.title = "150 caractères au plus.";
      const items = lines(it.itemsText);
      if (items.length > 30) errors.items = "30 éléments détaillés au plus : regroupez-en ou retirez-en.";
      else if (items.some((l) => [...l].length > 500)) errors.items = "Un élément détaillé dépasse 500 caractères : raccourcissez-le.";
      if (d.isCurrent && it.dates.endDate && it.dates.endDate.year.trim() !== "") errors.endDate = "Une expérience en cours n'a pas de date de fin.";
      break;
    }
    case "education": {
      const d = it.data as EducationInput;
      required(errors, "institution", d.institution, "Indiquez l'établissement (école, université, organisme).");
      break;
    }
    case "certifications":
      required(errors, "name", (it.data as CertificationInput).name, "Indiquez le nom de la certification.");
      break;
    case "projects":
      required(errors, "name", (it.data as ProjectInput).name, "Indiquez le nom du projet.");
      break;
    case "skills":
      required(errors, "name", (it.data as SkillInput).name, "Indiquez le nom de la compétence.");
      break;
    case "languages":
      required(errors, "name", (it.data as LanguageInput).name, "Indiquez la langue.");
      break;
  }
  return errors;
}

/** Toutes les erreurs, par clé d'élément. */
export function reviewErrors(state: ReviewState): Map<string, Errors> {
  const all = new Map<string, Errors>();
  for (const list of LISTS) {
    for (const it of state[list] as ReviewItem<unknown>[]) {
      const e = itemErrors(list, it);
      if (Object.keys(e).length > 0) all.set(it.key, e);
    }
  }
  return all;
}

// --- Charge utile --------------------------------------------------------------------

const orNull = (s: string) => (s.trim() === "" ? null : s.trim());

/** Ce qui sera envoyé : éléments cochés (hors doublons), identité si au moins un champ est rempli. */
export function toImportInput(state: ReviewState): ProfileImportInput {
  const kept = <T>(list: ReviewItem<T>[]) => list.filter((i) => i.keep && !i.duplicate);
  const withDates = <T>(it: ReviewItem<T>): T => ({ ...it.data, ...datesOf(it as ReviewItem<unknown>, {}) });
  const id = state.identity;
  const hasIdentity = [...IDENTITY_FIELDS, ...CONTACT_KINDS].some((f) => id[f].trim() !== "");
  let profile: ProfileInput | null = null;
  if (hasIdentity) {
    const text = Object.fromEntries(PROFILE_TEXT_FIELDS.map((f) => [f, null])) as Record<(typeof PROFILE_TEXT_FIELDS)[number], string | null>;
    for (const f of IDENTITY_FIELDS) text[f] = orNull(id[f]);
    profile = { ...text, contacts: Object.fromEntries(CONTACT_KINDS.map((k) => [k, orNull(id[k])])) as Record<ContactKind, string | null> };
  }
  return {
    profile,
    experiences: kept(state.experiences).map((it) => {
      const d = withDates(it);
      return {
        ...d,
        endDate: d.isCurrent ? null : d.endDate,
        title: d.title.trim(),
        items: lines(it.itemsText).map((text, i) => ({ kind: it.data.items[i]?.kind ?? "mission", text })),
      };
    }),
    education: kept(state.education).map(withDates),
    certifications: kept(state.certifications).map(withDates),
    projects: kept(state.projects).map((it) => it.data),
    skills: kept(state.skills).map((it) => ({ ...it.data, name: it.data.name.trim() })),
    languages: kept(state.languages).map((it) => ({ ...it.data, name: it.data.name.trim() })),
  };
}

/** Nombre d'éléments qui seront enregistrés. */
export function keptCount(state: ReviewState): number {
  return LISTS.reduce((n, l) => n + (state[l] as ReviewItem<unknown>[]).filter((i) => i.keep && !i.duplicate).length, 0);
}
