/**
 * Modifications du brouillon d'un CV (lot L6). Fonctions pures : chacune
 * renvoie un nouveau brouillon et laisse l'original intact.
 */
import type { ContactKind, CvDocument, CvSectionKind } from "../../lib/ipc";
import { CONTACT_KINDS } from "../../lib/ipc";
import { sourceKey, type CvDraft, type DraftSection, type Source } from "./resolve";

/** Brouillon tiré d'un CV enregistré. */
export function toDraft(cv: CvDocument): CvDraft {
  return {
    title: cv.title,
    targetId: cv.targetId,
    template: cv.template,
    language: cv.language,
    layout: { ...cv.layout },
    texts: { ...cv.texts },
    contacts: [...cv.contacts],
    sections: cv.sections.map((s) => ({
      kind: s.kind,
      title: s.title,
      included: s.included,
      pageBreakBefore: s.pageBreakBefore,
      entries: s.entries.map((e) => ({
        sourceType: e.sourceType,
        sourceId: e.sourceId,
        hiddenItems: [...e.hiddenItems],
        itemTexts: [...e.itemTexts],
        titleText: e.titleText,
      })),
    })),
  };
}

/** Déplace l'élément `index` de `delta` places ; hors limites, rien ne change. */
function move<T>(list: readonly T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item as T);
  return next;
}

const isWritten = (t: { text: string }) => t.text.trim() !== "";

function withSection(d: CvDraft, kind: CvSectionKind, change: (s: DraftSection) => DraftSection): CvDraft {
  return { ...d, sections: d.sections.map((s) => (s.kind === kind ? change(s) : s)) };
}

export const moveSection = (d: CvDraft, index: number, delta: number): CvDraft => ({ ...d, sections: move(d.sections, index, delta) });

export function updateSection(d: CvDraft, kind: CvSectionKind, patch: Partial<Pick<DraftSection, "title" | "included" | "pageBreakBefore">>): CvDraft {
  const next = withSection(d, kind, (s) => ({ ...s, ...patch }));
  if (patch.included !== false) return next;
  // Un texte propre laissé vide n'est plus visible dans une rubrique décochée : il bloquerait l'enregistrement.
  const summary = kind === "summary" && next.texts.summary && !isWritten(next.texts.summary) ? null : next.texts.summary;
  return withSection({ ...next, texts: { ...next.texts, summary } }, kind, (s) => ({
    ...s,
    entries: s.entries.map((e) => ({ ...e, itemTexts: e.itemTexts.filter(isWritten) })),
  }));
}

export const moveEntry = (d: CvDraft, kind: CvSectionKind, index: number, delta: number): CvDraft =>
  withSection(d, kind, (s) => ({ ...s, entries: move(s.entries, index, delta) }));

/** Déplace un élément à une position donnée (glisser-déposer). Indices hors bornes : liste inchangée. */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

export const moveSectionTo = (d: CvDraft, from: number, to: number): CvDraft => ({ ...d, sections: moveTo(d.sections, from, to) });

export const moveEntryTo = (d: CvDraft, kind: CvSectionKind, from: number, to: number): CvDraft =>
  withSection(d, kind, (s) => ({ ...s, entries: moveTo(s.entries, from, to) }));

export const removeEntry = (d: CvDraft, kind: CvSectionKind, index: number): CvDraft =>
  withSection(d, kind, (s) => ({ ...s, entries: s.entries.filter((_, i) => i !== index) }));

/** Ajoute la source en fin de rubrique, si elle ne figure pas déjà sur le CV. */
export function addEntry(d: CvDraft, kind: CvSectionKind, source: Pick<Source, "type" | "id">): CvDraft {
  if (usedSources(d).has(sourceKey(source.type, source.id))) return d;
  return withSection(d, kind, (s) => ({ ...s, entries: [...s.entries, { sourceType: source.type, sourceId: source.id, hiddenItems: [], itemTexts: [], titleText: null }] }));
}

/** Affiche ou masque un élément détaillé d'une expérience dans ce CV. */
export const toggleItem = (d: CvDraft, kind: CvSectionKind, index: number, itemId: string): CvDraft =>
  withSection(d, kind, (s) => ({
    ...s,
    entries: s.entries.map((e, i) =>
      i !== index
        ? e
        : {
            ...e,
            hiddenItems: e.hiddenItems.includes(itemId) ? e.hiddenItems.filter((x) => x !== itemId) : [...e.hiddenItems, itemId],
            itemTexts: e.itemTexts.filter((t) => t.itemId !== itemId || isWritten(t)),
          },
    ),
  }));

/** Coordonnées affichées, toujours dans l'ordre de la page Identité. */
export function toggleContact(d: CvDraft, kind: ContactKind): CvDraft {
  const on = new Set(d.contacts);
  if (on.has(kind)) on.delete(kind);
  else on.add(kind);
  return { ...d, contacts: CONTACT_KINDS.filter((k) => on.has(k)) };
}

/** Sources déjà présentes sur le CV, toutes rubriques confondues. */
export function usedSources(d: CvDraft): Set<string> {
  return new Set(d.sections.flatMap((s) => s.entries.map((e) => sourceKey(e.sourceType, e.sourceId))));
}

/** Range les rubriques dans l'ordre donné (ordre conseillé par un modèle). */
export function applySectionOrder(d: CvDraft, order: readonly CvSectionKind[]): CvDraft {
  const rank = (k: CvSectionKind) => order.indexOf(k);
  return { ...d, sections: [...d.sections].sort((a, b) => rank(a.kind) - rank(b.kind)) };
}

/** Comparaison de deux brouillons (pour savoir s'il reste des modifications à enregistrer). */
export const sameDraft = (a: CvDraft, b: CvDraft) => JSON.stringify(a) === JSON.stringify(b);
