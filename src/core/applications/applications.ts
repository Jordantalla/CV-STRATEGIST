/**
 * Candidatures (§8, L24) : règles de saisie, filtres, relances.
 * Les mêmes limites sont vérifiées par le processus natif (db/application.rs).
 */
import type { Application, ApplicationInput, ApplicationStatus } from "../../lib/ipc";

export const APPLICATION_LIMITS = { company: 120, position: 160, location: 120, offerUrl: 2000, coverLetter: 20_000, notes: 10_000, nextAction: 300 } as const;

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  to_prepare: "À préparer",
  to_send: "À envoyer",
  sent: "Envoyée",
  waiting: "En attente",
  interview: "Entretien",
  technical_test: "Test technique",
  rejected: "Refusée",
  offer_received: "Offre reçue",
  abandoned: "Abandonnée",
};

/** Statuts après lesquels il n'y a plus rien à relancer. */
export const CLOSED: ReadonlySet<ApplicationStatus> = new Set(["rejected", "offer_received", "abandoned"]);

export interface ApplicationValues {
  company: string;
  position: string;
  location: string;
  contractType: string;
  offerUrl: string;
  appliedOn: string;
  offerId: string;
  cvVersionId: string;
  coverLetter: string;
  status: ApplicationStatus;
  notes: string;
  followUpOn: string;
  nextAction: string;
}

const chars = (s: string) => [...s.trim()].length;

/** Date « AAAA-MM-JJ » réelle, années 1900 à 2100 (comme Rust). */
export function isDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1900 && y <= 2100 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Adresse http(s) avec un nom d'hôte et sans identifiants ; Rust refait le contrôle. */
export function isOfferUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

export function validateApplication(v: ApplicationValues): { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (chars(v.company) === 0) errors.company = "required";
  if (chars(v.position) === 0) errors.position = "required";
  for (const key of Object.keys(APPLICATION_LIMITS) as (keyof typeof APPLICATION_LIMITS)[]) {
    if (chars(v[key]) > APPLICATION_LIMITS[key]) errors[key] = "too_long";
  }
  if (v.offerUrl.trim() !== "" && !errors.offerUrl && !isOfferUrl(v.offerUrl)) errors.offerUrl = "format";
  for (const key of ["appliedOn", "followUpOn"] as const) {
    if (v[key] !== "" && !isDate(v[key])) errors[key] = "format";
  }
  return { errors };
}

/** Données à renvoyer pour changer le seul statut d'une candidature. */
export function withStatus(a: Application, status: ApplicationStatus): ApplicationInput {
  return {
    company: a.company,
    position: a.position,
    location: a.location,
    contractType: a.contractType,
    offerUrl: a.offerUrl,
    appliedOn: a.appliedOn,
    offerId: a.offerId,
    cvVersionId: a.cvVersionId,
    coverLetter: a.coverLetter,
    status,
    notes: a.notes,
    followUpOn: a.followUpOn,
    nextAction: a.nextAction,
  };
}

/** Relances à faire, les plus anciennes d'abord. */
export function dueFollowUps(list: readonly Application[], day: string): Application[] {
  return list.filter((a) => ["today", "overdue"].includes(followUpOf(a, day))).sort((x, y) => (x.followUpOn ?? "").localeCompare(y.followUpOn ?? ""));
}

/** Envoyée et pas encore close (D-040). */
export const ACTIVE_STATUSES: ReadonlySet<ApplicationStatus> = new Set(["sent", "waiting", "interview", "technical_test"]);

/** Groupes ouverts depuis les chiffres du tableau de bord (L31). */
export const GROUPS = ["active", "interviews", "due"] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_LABEL: Record<Group, string> = { active: "En cours", interviews: "Avec entretien", due: "Relances à faire" };

/** Candidatures d'un groupe : mêmes règles que les chiffres du tableau de bord. */
export function inGroup(list: readonly Application[], group: Group, day: string): Application[] {
  switch (group) {
    case "active":
      return list.filter((a) => ACTIVE_STATUSES.has(a.status));
    case "interviews":
      return list.filter((a) => a.history.some((e) => e.status === "interview"));
    case "due":
      return dueFollowUps(list, day);
  }
}

/** Date du jour « AAAA-MM-JJ », à l'heure locale. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export type FollowUp = "none" | "later" | "today" | "overdue";

/** Relance : rien n'est appliqué, seulement signalé (D-040). */
export function followUpOf(a: Pick<Application, "followUpOn" | "status">, day: string): FollowUp {
  if (a.followUpOn === null || CLOSED.has(a.status)) return "none";
  if (a.followUpOn > day) return "later";
  return a.followUpOn === day ? "today" : "overdue";
}

export interface Filters {
  company: string;
  position: string;
  status: ApplicationStatus | "";
  /** Bornes de la date de candidature, incluses ; vides = sans borne. */
  from: string;
  to: string;
}

export const NO_FILTERS: Filters = { company: "", position: "", status: "", from: "", to: "" };

/** Comparaison sans casse ni accents : « societe » trouve « Société ». */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");

/** Une candidature sans date sort dès qu'une borne de date est donnée. */
export function applyFilters(list: readonly Application[], f: Filters): Application[] {
  const company = fold(f.company.trim());
  const position = fold(f.position.trim());
  return list.filter(
    (a) =>
      (company === "" || fold(a.company).includes(company)) &&
      (position === "" || fold(a.position).includes(position)) &&
      (f.status === "" || a.status === f.status) &&
      (f.from === "" || (a.appliedOn !== null && a.appliedOn >= f.from)) &&
      (f.to === "" || (a.appliedOn !== null && a.appliedOn <= f.to)),
  );
}

/** « 22 décembre 2026 » pour une date « AAAA-MM-JJ » (sans décalage de fuseau). */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}
