/**
 * Formations et expériences : validation côté interface, pour signaler
 * toutes les erreurs avant l'envoi. Le processus natif reste l'autorité ;
 * mêmes limites et mêmes codes que src-tauri/src/db/{education,experience}.rs.
 */
import { fromParts, rangeOk, type DateCode, type DateParts } from "./dates";
import { charCount } from "./validate";

export type Code = "required" | "too_long" | DateCode;

export const EDUCATION_LIMITS = {
  institution: 150,
  degree: 200,
  specialty: 150,
  location: 120,
  description: 2000,
} as const;

export const EXPERIENCE_LIMITS = {
  title: 150,
  organization: 150,
  location: 120,
  tools: 500,
  itemText: 500,
} as const;

export const ITEMS_MAX = 30;

function text(value: string, max: number, required = false): Code | null {
  const t = value.trim();
  if (t === "") return required ? "required" : null;
  return charCount(t) > max ? "too_long" : null;
}

/** Dates converties, ou erreurs sur `startDate` / `endDate`. */
function dates(start: DateParts, end: DateParts, current: boolean) {
  const errors: { startDate?: Code; endDate?: Code } = {};
  const s = fromParts(start);
  const e = fromParts(end);
  if ("code" in s) errors.startDate = s.code;
  if ("code" in e) errors.endDate = e.code;
  const startIso = "iso" in s ? s.iso : null;
  const endIso = "iso" in e ? e.iso : null;
  if (!errors.endDate) {
    if (current && endIso) errors.endDate = "current";
    else if (!rangeOk(startIso, endIso)) errors.endDate = "before_start";
  }
  return { errors, startIso, endIso };
}

const clean = (errors: Record<string, Code | null | undefined>) =>
  Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) as Record<string, Code>;

export interface EducationValues {
  institution: string;
  degree: string;
  specialty: string;
  status: string;
  start: DateParts;
  end: DateParts;
  location: string;
  description: string;
}

export function validateEducation(v: EducationValues) {
  const d = dates(v.start, v.end, false);
  return {
    errors: clean({
      institution: text(v.institution, EDUCATION_LIMITS.institution, true),
      degree: text(v.degree, EDUCATION_LIMITS.degree),
      specialty: text(v.specialty, EDUCATION_LIMITS.specialty),
      status: v.status === "" ? "required" : null,
      ...d.errors,
      location: text(v.location, EDUCATION_LIMITS.location),
      description: text(v.description, EDUCATION_LIMITS.description),
    }),
    startDate: d.startIso,
    endDate: d.endIso,
  };
}

export interface ItemValues {
  key: string;
  id?: string;
  kind: string;
  text: string;
}

export interface ExperienceValues {
  kind: string;
  title: string;
  organization: string;
  contractType: string;
  start: DateParts;
  end: DateParts;
  isCurrent: boolean;
  location: string;
  tools: string;
  items: ItemValues[];
}

export function validateExperience(v: ExperienceValues) {
  const d = dates(v.start, v.end, v.isCurrent);
  const itemErrors: Record<string, Code> = {};
  for (const item of v.items) {
    const code = text(item.text, EXPERIENCE_LIMITS.itemText, true);
    if (code) itemErrors[item.key] = code;
  }
  return {
    errors: clean({
      kind: v.kind === "" ? "required" : null,
      title: text(v.title, EXPERIENCE_LIMITS.title, true),
      organization: text(v.organization, EXPERIENCE_LIMITS.organization),
      ...d.errors,
      location: text(v.location, EXPERIENCE_LIMITS.location),
      tools: text(v.tools, EXPERIENCE_LIMITS.tools),
    }),
    itemErrors,
    startDate: d.startIso,
    endDate: d.endIso,
  };
}
