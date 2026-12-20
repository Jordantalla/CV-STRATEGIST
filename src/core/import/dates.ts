/**
 * Dates d'un CV importé (L11) : « mars 2024 – août 2024 », « 2023 - 2024 »,
 * « 09/2021 à aujourd'hui », « depuis janv. 2025 », « Jan 2020 – Present ».
 * Résultat au format du profil : « AAAA » ou « AAAA-MM ».
 */

const MONTHS: [number, string[]][] = [
  [1, ["janvier", "janv", "jan", "january"]],
  [2, ["fevrier", "fevr", "fev", "february", "feb"]],
  [3, ["mars", "march", "mar"]],
  [4, ["avril", "avr", "april", "apr"]],
  [5, ["mai", "may"]],
  [6, ["juin", "june", "jun"]],
  [7, ["juillet", "juil", "july", "jul"]],
  [8, ["aout", "august", "aug"]],
  [9, ["septembre", "sept", "september", "sep"]],
  [10, ["octobre", "october", "oct"]],
  [11, ["novembre", "november", "nov"]],
  [12, ["decembre", "december", "dec"]],
];

/** Sans accents ni majuscules, pour comparer des libellés. */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const MONTH_BY_NAME = new Map(MONTHS.flatMap(([n, names]) => names.map((name) => [name, n] as const)));
// Les accents sont acceptés tels quels dans le texte : la regex est appliquée au texte « plié ».
const MONTH_RE = [...MONTH_BY_NAME.keys()].sort((a, b) => b.length - a.length).join("|");
const DATE = `(?:(?:\\b(${MONTH_RE})\\.?\\s+|(?<!\\d)(\\d{1,2})\\s*[/.-]\\s*)?(?<!\\d)((?:19|20)\\d{2})(?!\\d))`;
const PRESENT = "aujourd'?hui|aujourd’hui|present|maintenant|actuel(?:lement)?|en cours|ce jour|now|current|today";
const SEP = "\\s*(?:–|—|-|−|à|au|a|to|jusqu'?a|>|→)\\s*";
const RANGE = new RegExp(`(?:(?:depuis|since|des)\\s+${DATE})|(?:${DATE}(?:${SEP}(?:${DATE}|(${PRESENT})))?)`, "i");

export interface FoundDates {
  start: string | null;
  end: string | null;
  isCurrent: boolean;
  /** Position et longueur de la période dans le texte d'origine (pour l'en retirer). */
  index: number;
  length: number;
}

function iso(month: string | undefined, numeric: string | undefined, year: string): string | null {
  let m: number | undefined;
  if (month) m = MONTH_BY_NAME.get(month.toLowerCase());
  else if (numeric) m = Number(numeric);
  if (m !== undefined && (m < 1 || m > 12)) return null;
  return m ? `${year}-${String(m).padStart(2, "0")}` : year;
}

/**
 * Première période trouvée dans une ligne. Une année seule donne une date de
 * fin (diplôme, certification) : `start` reste nul.
 */
export function findDates(text: string): FoundDates | null {
  // Sur un texte NFC (normalisé à l'entrée de l'analyse), le pliage conserve la
  // longueur (un caractère accentué → une lettre) : les positions restent valables.
  const folded = fold(text);
  const m = RANGE.exec(folded);
  if (!m) return null;
  const [, sinceMonth, sinceNum, sinceYear, aMonth, aNum, aYear, bMonth, bNum, bYear, present] = m;
  if (sinceYear) {
    return { start: iso(sinceMonth, sinceNum, sinceYear), end: null, isCurrent: true, index: m.index, length: m[0].length };
  }
  const first = iso(aMonth, aNum, aYear as string);
  if (!first) return null;
  if (present) return { start: first, end: null, isCurrent: true, index: m.index, length: m[0].length };
  if (bYear) return { start: first, end: iso(bMonth, bNum, bYear), isCurrent: false, index: m.index, length: m[0].length };
  return { start: null, end: first, isCurrent: false, index: m.index, length: m[0].length };
}

/** Retire la période d'une ligne, avec les séparateurs laissés orphelins. */
export function withoutDates(text: string, found: FoundDates): string {
  const rest = text.slice(0, found.index) + " " + text.slice(found.index + found.length);
  return rest
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,;])/g, "$1")
    .replace(/^[\s,;|·•–—-]+|[\s,;|·•–—:(-]+$/g, "")
    .trim();
}

/** Comparaison de deux dates du profil (« AAAA » < « AAAA-MM » de la même année ne compte pas). */
export function before(a: string, b: string): boolean {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  if (ya !== yb) return (ya ?? 0) < (yb ?? 0);
  return ma !== undefined && mb !== undefined && ma < mb;
}

/** Mois courant au format « AAAA-MM ». */
export const thisMonth = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
