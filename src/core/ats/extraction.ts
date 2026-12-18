/**
 * Contrôle du texte extrait d'un PDF, tel qu'un logiciel de recrutement (ATS)
 * le lirait : chaque fragment attendu est-il présent, dans le bon ordre, avec
 * ses accents et ses espaces ? Les coordonnées sont-elles lisibles et cliquables ?
 *
 * Module pur : il reçoit le texte déjà extrait (voir src/lib/pdf).
 */

/** Structure minimale du CV nécessaire au contrôle (compatible avec CvRenderData). */
export interface CvTextSource {
  person: { name: string; headline: string | null; contacts: string[] };
  sections: Array<
    | { kind: "text"; title: string; text: string }
    | {
        kind: "entries";
        title: string;
        entries: Array<{ title: string; org: string | null; place: string | null; period: string; bullets: string[] }>;
      }
    | { kind: "list"; title: string; items: string[] }
  >;
}

export interface ExtractedPage {
  /** Texte de la page dans l'ordre de lecture du flux PDF, lignes séparées par « \n ». */
  text: string;
  /** Cibles des liens cliquables de la page. */
  links: string[];
}

export type FragmentKind = "name" | "headline" | "contact" | "section_title" | "text" | "entry" | "item";

export interface Fragment {
  kind: FragmentKind;
  text: string;
  /**
   * Détails de l'en-tête d'une entrée (organisme, période, lieu) : leur ordre
   * entre eux dépend du modèle (période sur la ligne du titre ou non). Ils
   * doivent suivre le titre de l'entrée et précéder ses puces, dans n'importe quel ordre.
   */
  group?: number;
}

export interface ExtractionReport {
  pageCount: number;
  /** Texte extrait, pour l'aperçu « tel que lu par un ATS ». */
  extractedText: string;
  checked: number;
  missing: Fragment[];
  outOfOrder: Fragment[];
  /** Présents seulement si l'on ignore les accents : accents perdus ou altérés. */
  accentsAltered: Fragment[];
  /** Mots collés ou coupés : présents seulement en ignorant les espaces, ou collés à un mot voisin. */
  spacingAltered: Fragment[];
  /** Coordonnées qui devraient être cliquables et ne le sont pas. */
  linksMissing: string[];
  /**
   * Les coordonnées renseignées sont-elles lisibles dès la page 1 ?
   * `null` : aucune coordonnée de ce type dans le CV.
   */
  contactsOnFirstPage: { email: boolean | null; phone: boolean | null };
  ok: boolean;
}

/** Cible du lien attendu pour une coordonnée (miroir des règles du modèle Typst). */
export function expectedLinkTarget(contact: string): string | null {
  const c = contact.trim();
  if (c.includes("@") && !c.includes(" ") && !c.includes("/")) return `mailto:${c}`;
  if (c.startsWith("https://")) return c;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(c.toLowerCase())) return `https://${c}`;
  return null;
}

export function expectedFragments(cv: CvTextSource): Fragment[] {
  const out: Fragment[] = [{ kind: "name", text: cv.person.name }];
  if (cv.person.headline) out.push({ kind: "headline", text: cv.person.headline });
  for (const c of cv.person.contacts) out.push({ kind: "contact", text: c });
  for (const s of cv.sections) {
    out.push({ kind: "section_title", text: s.title });
    if (s.kind === "text") {
      if (s.text.trim()) out.push({ kind: "text", text: s.text });
    } else if (s.kind === "entries") {
      for (const e of s.entries) {
        const group = out.length;
        out.push({ kind: "entry", text: e.title });
        if (e.org) out.push({ kind: "entry", text: e.org, group });
        if (e.period) out.push({ kind: "entry", text: e.period, group });
        if (e.place) out.push({ kind: "entry", text: e.place, group });
        for (const b of e.bullets) out.push({ kind: "item", text: b });
      }
    } else {
      for (const i of s.items) out.push({ kind: "item", text: i });
    }
  }
  return out.filter((f) => f.text.trim() !== "");
}

/** Forme canonique : Unicode NFC, espaces typographiques unifiés, coupures « -\n » recollées. */
export function normalize(s: string): string {
  return s
    .normalize("NFC")
    .replace(/[\u00a0\u2007\u202f\u2009\u200a]/g, " ")
    .replace(/-\s*\n\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const stripSpaces = (s: string) => s.replace(/\s+/g, "");
const stripAccents = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * Le fragment trouvé en `at` est-il séparé de ses voisins ? Un fragment collé
 * à un mot (« ExempleAnalyste ») serait mal lu par un ATS.
 */
function isolated(haystack: string, at: number, needle: string): boolean {
  const before = haystack[at - 1];
  const after = haystack[at + needle.length];
  const glued = (c: string | undefined, edge: string | undefined) =>
    c !== undefined && edge !== undefined && WORD_CHAR.test(c) && WORD_CHAR.test(edge);
  return !glued(before, needle[0]) && !glued(after, needle[needle.length - 1]);
}

type Located = { end: number; inOrder: boolean; isolated: boolean };

/** Recherche séquentielle : le fragment doit apparaître après le précédent. */
function locate(haystack: string, needle: string, from: number): Located | null {
  const after = haystack.indexOf(needle, from);
  if (after >= 0) {
    return { end: after + needle.length, inOrder: true, isolated: isolated(haystack, after, needle) };
  }
  const anywhere = haystack.indexOf(needle);
  return anywhere >= 0 ? { end: from, inOrder: false, isolated: isolated(haystack, anywhere, needle) } : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function isEmail(contact: string): boolean {
  return EMAIL.test(contact.trim());
}

/** Numéro de téléphone : uniquement chiffres et séparateurs usuels, 8 à 15 chiffres. */
export function isPhone(contact: string): boolean {
  const c = contact.trim();
  const digits = c.replace(/\D/g, "").length;
  return /^\+?[\d\s.()-]+$/.test(c) && digits >= 8 && digits <= 15;
}

function allOnPage(contacts: string[], page: string): boolean | null {
  if (contacts.length === 0) return null;
  return contacts.every((c) => page.includes(normalize(c)));
}

export function checkExtraction(cv: CvTextSource, pages: ExtractedPage[]): ExtractionReport {
  const raw = pages.map((p) => p.text).join("\n");
  const text = normalize(raw);
  const textNoSpace = stripSpaces(text);
  const textNoAccent = stripAccents(text);

  const fragments = expectedFragments(cv);
  const missing: Fragment[] = [];
  const outOfOrder: Fragment[] = [];
  const accentsAltered: Fragment[] = [];
  const spacingAltered: Fragment[] = [];

  let cursor = 0;
  // Détails d'en-tête en cours : cherchés à partir du titre de l'entrée.
  let group: { id: number; start: number; end: number } | null = null;
  for (const f of fragments) {
    if (group && f.group !== group.id) {
      cursor = group.end;
      group = null;
    }
    if (f.group !== undefined && !group) group = { id: f.group, start: cursor, end: cursor };
    const needle = normalize(f.text);
    const found = locate(text, needle, group ? group.start : cursor);
    if (found) {
      if (!found.inOrder) outOfOrder.push(f);
      else if (group) group.end = Math.max(group.end, found.end);
      else cursor = found.end;
      if (!found.isolated) spacingAltered.push(f);
    } else if (textNoSpace.includes(stripSpaces(needle))) {
      spacingAltered.push(f);
    } else if (textNoAccent.includes(stripAccents(needle))) {
      accentsAltered.push(f);
    } else {
      missing.push(f);
    }
  }

  const links = new Set(pages.flatMap((p) => p.links));
  const linksMissing = cv.person.contacts
    .map(expectedLinkTarget)
    .filter((t): t is string => t !== null && !links.has(t));

  const first = normalize(pages[0]?.text ?? "");
  const contactsOnFirstPage = {
    email: allOnPage(cv.person.contacts.filter(isEmail), first),
    phone: allOnPage(cv.person.contacts.filter(isPhone), first),
  };

  return {
    pageCount: pages.length,
    extractedText: raw,
    checked: fragments.length,
    missing,
    outOfOrder,
    accentsAltered,
    spacingAltered,
    linksMissing,
    contactsOnFirstPage,
    ok:
      missing.length + outOfOrder.length + accentsAltered.length + spacingAltered.length + linksMissing.length === 0 &&
      contactsOnFirstPage.email !== false &&
      contactsOnFirstPage.phone !== false,
  };
}
