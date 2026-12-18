/**
 * Compétences, certifications, projets, langues : validation côté interface.
 * Le processus natif reste l'autorité ; mêmes limites et mêmes codes que
 * src-tauri/src/db/{skill,certification,project,language}.rs.
 */
import { fromParts, type DateCode, type DateParts } from "./dates";
import { charCount, checkWebUrl, type FieldCode } from "./validate";

export type Code = "required" | FieldCode | DateCode;
type Errors = Record<string, Code>;

export const SKILL_LIMITS = { name: 100, usageContext: 500 } as const;
export const EVIDENCE_MAX = 20;
export const CERTIFICATION_LIMITS = { name: 150, issuer: 150, duration: 60, credentialId: 100, verificationUrl: 300 } as const;
export const PROJECT_LIMITS = {
  name: 150,
  goal: 1000,
  context: 1000,
  description: 3000,
  technologies: 500,
  contributions: 2000,
  results: 2000,
  repoUrl: 300,
  demoUrl: 300,
} as const;
export const LANGUAGE_LIMITS = { name: 60, certification: 150 } as const;

function text(value: string, max: number, required = false): Code | null {
  const t = value.trim();
  if (t === "") return required ? "required" : null;
  return charCount(t) > max ? "too_long" : null;
}

function url(value: string, max: number): Code | null {
  const t = value.trim();
  if (t === "") return null;
  const r = checkWebUrl(t, max);
  return "code" in r ? r.code : null;
}

const clean = (errors: Record<string, Code | null>): Errors =>
  Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) as Errors;

export interface SkillValues {
  name: string;
  category: string;
  declaredLevel: string;
  masteryStatus: string;
  usageContext: string;
}

export function validateSkill(v: SkillValues): { errors: Errors } {
  return {
    errors: clean({
      name: text(v.name, SKILL_LIMITS.name, true),
      category: v.category === "" ? "required" : null,
      masteryStatus: v.masteryStatus === "" ? "required" : null,
      usageContext: text(v.usageContext, SKILL_LIMITS.usageContext),
    }),
  };
}

export interface CertificationValues {
  name: string;
  issuer: string;
  date: DateParts;
  duration: string;
  credentialId: string;
  verificationUrl: string;
  status: string;
}

export function validateCertification(v: CertificationValues): { errors: Errors; date: string | null } {
  const d = fromParts(v.date);
  return {
    errors: clean({
      name: text(v.name, CERTIFICATION_LIMITS.name, true),
      issuer: text(v.issuer, CERTIFICATION_LIMITS.issuer),
      status: v.status === "" ? "required" : null,
      date: "code" in d ? d.code : null,
      duration: text(v.duration, CERTIFICATION_LIMITS.duration),
      credentialId: text(v.credentialId, CERTIFICATION_LIMITS.credentialId),
      verificationUrl: url(v.verificationUrl, CERTIFICATION_LIMITS.verificationUrl),
    }),
    date: "iso" in d ? d.iso : null,
  };
}

export type ProjectValues = Record<Exclude<keyof typeof PROJECT_LIMITS, never>, string> & { kind: string; status: string };

export function validateProject(v: ProjectValues): { errors: Errors } {
  const L = PROJECT_LIMITS;
  return {
    errors: clean({
      name: text(v.name, L.name, true),
      kind: v.kind === "" ? "required" : null,
      goal: text(v.goal, L.goal),
      context: text(v.context, L.context),
      description: text(v.description, L.description),
      technologies: text(v.technologies, L.technologies),
      contributions: text(v.contributions, L.contributions),
      results: text(v.results, L.results),
      repoUrl: url(v.repoUrl, L.repoUrl),
      demoUrl: url(v.demoUrl, L.demoUrl),
    }),
  };
}

export interface LanguageValues {
  name: string;
  overallLevel: string;
  listening: string;
  speaking: string;
  reading: string;
  writing: string;
  certification: string;
}

export function validateLanguage(v: LanguageValues): { errors: Errors } {
  return {
    errors: clean({
      name: text(v.name, LANGUAGE_LIMITS.name, true),
      certification: text(v.certification, LANGUAGE_LIMITS.certification),
    }),
  };
}

/**
 * Niveau déclaré élevé pour une compétence seulement étudiée ou en cours
 * d'apprentissage : la déclaration risque d'être trompeuse (§4.1 E).
 * Signalé à l'utilisateur, jamais bloquant.
 */
export function levelOutrunsMastery(level: string, mastery: string): boolean {
  return (level === "advanced" || level === "expert") && (mastery === "theoretical" || mastery === "learning");
}
