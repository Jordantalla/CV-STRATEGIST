/** Lecture du corpus de test (tests/fixtures/import) : une ligne = un paragraphe, « # » = titre stylé. */
import type { ImportedParagraph } from "./assess";

export function corpusParagraphs(text: string): ImportedParagraph[] {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l) => (l.startsWith("# ") ? { text: l.slice(2), heading: 2, listItem: false } : { text: l, heading: null, listItem: false }));
}
