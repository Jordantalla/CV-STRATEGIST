/**
 * Dates partielles : un CV indique souvent « 2023 » ou « mars 2023 »
 * plutôt qu'une date complète. Voir PROPOSITION_TECHNIQUE.md §6
 * (champ `date_precision`).
 */

export type DatePrecision = "year" | "month" | "day";

export interface PartialDate {
  year: number;
  /** 1 à 12 ; absent si la précision est « year ». */
  month?: number;
  /** 1 à 31 ; absent si la précision est « year » ou « month ». */
  day?: number;
}

export type PartialDateError =
  | "year_out_of_range"
  | "month_out_of_range"
  | "day_out_of_range"
  | "day_without_month";

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

const MONTHS_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
] as const;

export function precisionOf(date: PartialDate): DatePrecision {
  if (date.day !== undefined) return "day";
  if (date.month !== undefined) return "month";
  return "year";
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function validatePartialDate(date: PartialDate): PartialDateError[] {
  const errors: PartialDateError[] = [];
  if (!Number.isInteger(date.year) || date.year < MIN_YEAR || date.year > MAX_YEAR) {
    errors.push("year_out_of_range");
  }
  if (date.month !== undefined && (!Number.isInteger(date.month) || date.month < 1 || date.month > 12)) {
    errors.push("month_out_of_range");
  }
  if (date.day !== undefined) {
    if (date.month === undefined) {
      errors.push("day_without_month");
    } else if (
      !Number.isInteger(date.day) ||
      date.day < 1 ||
      (errors.length === 0 && date.day > daysInMonth(date.year, date.month))
    ) {
      errors.push("day_out_of_range");
    }
  }
  return errors;
}

/** Formate une date partielle en français : « 2023 », « mars 2023 », « 5 mars 2023 ». */
export function formatPartialDateFr(date: PartialDate): string {
  const month = date.month !== undefined ? MONTHS_FR[date.month - 1] : undefined;
  if (month === undefined) return String(date.year);
  if (date.day === undefined) return `${month} ${date.year}`;
  return `${date.day === 1 ? "1er" : date.day} ${month} ${date.year}`;
}

/**
 * Compare deux dates partielles au niveau de précision commun le plus fin.
 * Renvoie un nombre négatif, nul ou positif. « 2023 » et « mars 2023 »
 * sont considérées comme égales : on ne peut pas les ordonner sans inventer.
 */
export function comparePartialDates(a: PartialDate, b: PartialDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month === undefined || b.month === undefined) return 0;
  if (a.month !== b.month) return a.month - b.month;
  if (a.day === undefined || b.day === undefined) return 0;
  return a.day - b.day;
}

export type RangeIssue = "end_before_start";

/** Une période sans date de fin est « en cours » et toujours cohérente. */
export function checkRange(start: PartialDate, end?: PartialDate): RangeIssue | null {
  if (end === undefined) return null;
  return comparePartialDates(end, start) < 0 ? "end_before_start" : null;
}
