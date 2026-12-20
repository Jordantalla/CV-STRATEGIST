/**
 * Extraction du texte d'un PDF avec pdf.js, dans l'ordre du flux du document
 * (celui que lisent la plupart des ATS). Le module pdf.js est injecté pour
 * fonctionner à l'identique dans l'application (navigateur) et dans les tests (Node).
 */
import type { ExtractedPage } from "../../core/ats/extraction";

/** Sous-ensemble de l'API pdf.js utilisé ici. */
export interface PdfJsLike {
  getDocument(params: {
    data: Uint8Array;
    isEvalSupported?: boolean;
    useSystemFonts?: boolean;
    disableFontFace?: boolean;
    stopAtErrors?: boolean;
  }): { promise: Promise<PdfDocumentLike>; destroy(): Promise<void> };
}

interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<{
    getTextContent(): Promise<{ items: PdfTextItem[] }>;
    getAnnotations(): Promise<Array<{ subtype?: string; url?: string; unsafeUrl?: string }>>;
  }>;
}

export interface PdfTextItem {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
}

/** Écart vertical (en points) au-delà duquel deux fragments sont sur des lignes différentes. */
const LINE_GAP_PT = 2;

/**
 * Assemble les fragments dans l'ordre du flux. Un retour à la ligne est inséré
 * quand pdf.js le signale (hasEOL) OU quand la ligne de base change : sans cela,
 * deux lignes consécutives (un nom et un titre) seraient lues collées.
 */
export function joinItems(items: PdfTextItem[]): string {
  let out = "";
  let lastY: number | null = null;
  for (const item of items) {
    const y = item.transform?.[5];
    const str = item.str ?? "";
    if (str !== "" && y !== undefined && lastY !== null && Math.abs(y - lastY) > LINE_GAP_PT && !out.endsWith("\n")) {
      out += "\n";
    }
    out += str + (item.hasEOL ? "\n" : "");
    if (str !== "" && y !== undefined) lastY = y;
  }
  return out;
}

interface Placed {
  str: string;
  x: number;
  y: number;
  w: number;
}

/** Lignes de haut en bas, fragments de gauche à droite (espace ajouté entre deux fragments éloignés). */
function linesOf(items: Placed[]): string[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Placed[][] = [];
  for (const it of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs((line[0] as Placed).y - it.y) <= LINE_GAP_PT) line.push(it);
    else lines.push([it]);
  }
  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    let out = "";
    let end: number | null = null;
    for (const it of line) {
      if (end !== null && it.x - end > 1.5 && !out.endsWith(" ") && !it.str.startsWith(" ")) out += " ";
      out += it.str;
      end = it.x + it.w;
    }
    return out.trim();
  });
}

/**
 * Ordre de lecture pour l'**import** (L11) : un CV en deux colonnes (colonne
 * latérale) est lu colonne par colonne, au lieu de mélanger les lignes des deux.
 *
 * Une gouttière est retenue si aucun fragment ne la traverse entre le haut et
 * le bas des colonnes (seuls un en-tête et un pied de page pleine largeur sont
 * permis), si chaque côté porte au moins 15 % du texte et 4 lignes, et si les
 * lignes de gauche ne sont pas, pour la plupart, alignées sur celles de droite
 * (titres ou dates en marge : une seule colonne de lecture). Sinon, ordre du
 * flux du document. Un document en une colonne avec des dates alignées à
 * droite n'est donc pas coupé : ses lignes longues traversent toute gouttière.
 */
export function layoutLines(items: PdfTextItem[]): string[] {
  const placed: Placed[] = items
    .filter((i) => (i.str ?? "").trim() !== "" && i.transform)
    .map((i) => ({ str: i.str as string, x: (i.transform as number[])[4] ?? 0, y: (i.transform as number[])[5] ?? 0, w: i.width ?? 0 }));
  if (placed.length === 0) return [];
  const minX = Math.min(...placed.map((p) => p.x));
  const maxX = Math.max(...placed.map((p) => p.x + p.w));
  const total = placed.reduce((n, p) => n + p.str.length, 0);
  let best: { g: number; score: number } | null = null;
  for (let g = minX + 0.2 * (maxX - minX); g <= minX + 0.8 * (maxX - minX); g += 2) {
    const left = placed.filter((p) => p.x + p.w <= g);
    const right = placed.filter((p) => p.x >= g);
    const cross = placed.filter((p) => p.x < g && p.x + p.w > g);
    if (left.length === 0 || right.length === 0) continue;
    const cols = [...left, ...right];
    const top = Math.max(...cols.map((p) => p.y));
    const bottom = Math.min(...cols.map((p) => p.y));
    if (cross.some((p) => p.y <= top + LINE_GAP_PT && p.y >= bottom - LINE_GAP_PT)) continue;
    const chars = (list: Placed[]) => list.reduce((n, p) => n + p.str.length, 0);
    const score = Math.min(chars(left), chars(right));
    const rows = (list: Placed[]) => new Set(list.map((p) => Math.round(p.y))).size;
    if (score < 0.15 * total || rows(left) < 4 || rows(right) < 4) continue;
    // Titres en marge (« Professionnel moderne ») : chaque ligne de gauche a sa
    // voisine à droite sur la même ligne. Une vraie colonne a son propre fil.
    const aligned = left.filter((l) => right.some((r) => Math.abs(r.y - l.y) <= LINE_GAP_PT)).length;
    if (aligned / left.length > 0.6) continue;
    if (!best || score > best.score) best = { g, score };
  }
  // Une seule colonne : ordre du flux du document, déjà vérifié pour la relecture ATS.
  if (!best) return joinItems(items).split("\n").filter((l) => l.trim() !== "");
  const g = best.g;
  const cols = placed.filter((p) => p.x + p.w <= g || p.x >= g);
  const top = Math.max(...cols.map((p) => p.y));
  const cross = placed.filter((p) => p.x < g && p.x + p.w > g);
  return [
    ...linesOf(cross.filter((p) => p.y > top)),
    ...linesOf(placed.filter((p) => p.x + p.w <= g)),
    ...linesOf(placed.filter((p) => p.x >= g)),
    ...linesOf(cross.filter((p) => p.y <= top)),
  ];
}

/** Limite de sécurité : un CV n'a pas de raison de dépasser ce nombre de pages. */
const MAX_PAGES = 20;

/**
 * `layout` : ordre de lecture tenant compte des colonnes (import) ; sinon
 * ordre du flux du document (relecture « comme un ATS »).
 */
export async function extractPdfText(pdfjs: PdfJsLike, bytes: Uint8Array, options: { layout?: boolean } = {}): Promise<ExtractedPage[]> {
  const task = pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false, // aucune évaluation de code issue du PDF
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PAGES) throw new Error(`PDF trop long (${doc.numPages} pages).`);
    const pages: ExtractedPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const text = options.layout ? layoutLines(content.items).join("\n") : joinItems(content.items);
      const links = (await page.getAnnotations())
        .filter((a) => a.subtype === "Link")
        .map((a) => a.url ?? a.unsafeUrl)
        .filter((u): u is string => typeof u === "string");
      pages.push({ text, links });
    }
    return pages;
  } finally {
    await task.destroy(); // libère le worker et la mémoire, y compris en cas d'erreur
  }
}

/** Cause d'échec de lecture d'un PDF, traduite en code d'import. */
export function pdfErrorCode(error: unknown): "encrypted" | "malformed" {
  const name = (error as { name?: unknown } | null)?.name;
  return name === "PasswordException" ? "encrypted" : "malformed";
}
