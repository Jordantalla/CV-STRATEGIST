/**
 * Restaurer une version enregistrée (L9, D-024). L'état figé peut désigner des
 * éléments supprimés du profil (ou un objectif supprimé) depuis : ils ne
 * peuvent plus figurer sur le CV, donc ils sont retirés et comptés pour être
 * signalés. Le texte, lui, est celui du profil actuel, sauf les
 * textes propres à ce CV, repris de la version. Seule la version garde
 * tout le contenu d'origine (aperçu et export de la version).
 */
import type { CvSaveInput } from "../../lib/ipc";
import { sourceKey, type CvDraft, type Source } from "./resolve";

export interface Restored {
  draft: CvDraft;
  /** Entrées et éléments détaillés absents du profil actuel, non repris. */
  dropped: number;
  /** L'objectif visé de la version n'existe plus. */
  targetDropped: boolean;
}

export function restoreVersion(state: CvSaveInput, index: Map<string, Source>, targetIds: ReadonlySet<string>): Restored {
  let dropped = 0;
  const sections = state.sections.map((s) => ({
    ...s,
    entries: s.entries.flatMap((e) => {
      const source = index.get(sourceKey(e.sourceType, e.sourceId));
      if (!source) {
        dropped += 1;
        return [];
      }
      const known = new Set(source.items.map((i) => i.id));
      const hiddenItems = e.hiddenItems.filter((id) => known.has(id));
      const itemTexts = e.itemTexts.filter((t) => known.has(t.itemId));
      dropped += new Set([...e.hiddenItems, ...e.itemTexts.map((t) => t.itemId)].filter((id) => !known.has(id))).size;
      return [{ ...e, hiddenItems, itemTexts }];
    }),
  }));
  const targetDropped = state.targetId !== null && !targetIds.has(state.targetId);
  return {
    draft: { ...state, layout: { ...state.layout }, texts: { ...state.texts }, contacts: [...state.contacts], targetId: targetDropped ? null : state.targetId, sections },
    dropped,
    targetDropped,
  };
}

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** « 19 décembre 2026 à 01:10 » (heure locale). */
export const versionDate = (iso: string) => {
  const d = new Date(iso);
  return `${DATE.format(d)} à ${TIME.format(d)}`;
};

/** Nom proposé pour une nouvelle version : l'objectif visé s'il y en a un. */
export const suggestedLabel = (targetTitle: string | null | undefined) => (targetTitle ? `Pour ${targetTitle}` : "");
