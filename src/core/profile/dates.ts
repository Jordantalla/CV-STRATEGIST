/**
 * Dates partielles des formations et expériences : « 2023 » (année) ou
 * « 2023-03 » (mois). Un CV porte rarement le jour : il n'est pas demandé.
 * Règles identiques à src-tauri/src/db/text.rs (`partial_date`, `check_range`).
 */

export const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
] as const;

/** Saisie d'une date : mois facultatif ("01" à "12" ou ""), année en texte. */
export interface DateParts {
  month: string;
  year: string;
}

export const EMPTY_DATE: DateParts = { month: "", year: "" };

export type DateCode = "format" | "month_without_year" | "before_start" | "current";

export function toParts(iso: string | null): DateParts {
  if (!iso) return EMPTY_DATE;
  const [year = "", month = ""] = iso.split("-");
  return { year, month };
}

const YEAR = /^[0-9]{4}$/;

/** Valeur ISO partielle, `null` si vide, ou code d'erreur. */
export function fromParts(parts: DateParts): { iso: string | null } | { code: DateCode } {
  const year = parts.year.trim();
  if (year === "") return parts.month === "" ? { iso: null } : { code: "month_without_year" };
  if (!YEAR.test(year) || Number(year) < 1900 || Number(year) > 2100) return { code: "format" };
  if (parts.month === "") return { iso: year };
  if (!/^(0[1-9]|1[0-2])$/.test(parts.month)) return { code: "format" };
  return { iso: `${year}-${parts.month}` };
}

/** La fin ne précède pas le début ; avec une année seule, seules les années comptent. */
export function rangeOk(start: string | null, end: string | null): boolean {
  if (!start || !end) return true;
  if (start.length === 4 || end.length === 4) return start.slice(0, 4) <= end.slice(0, 4);
  return start <= end;
}

/** « mars 2023 », « 2023 ». */
export function formatDate(iso: string): string {
  const [year, month] = iso.split("-");
  return month ? `${MONTHS[Number(month) - 1] ?? ""} ${year}`.trim() : (year ?? "");
}

/**
 * Période lisible : « mars 2023 – aujourd'hui », « 2021 – 2023 »,
 * « jusqu'en juin 2022 », ou `null` sans aucune date.
 */
export function formatPeriod(start: string | null, end: string | null, current = false): string | null {
  const s = start ? formatDate(start) : null;
  const e = current ? "aujourd'hui" : end ? formatDate(end) : null;
  if (s && e) return s === e ? s : `${s} – ${e}`;
  if (s) return s;
  if (e) return current ? "en cours" : `jusqu'en ${e}`;
  return null;
}
