/**
 * Textes propres à un CV (L19, D-035) : ils remplacent un texte du profil sur
 * ce CV seulement. Le profil n'est jamais modifié d'ici.
 *
 * Chaque texte garde `base`, le texte du profil au moment de l'écriture : s'il
 * diffère du profil actuel, l'utilisateur est prévenu et décide.
 */
import type { CvSectionKind, ItemText, OwnText } from "../../lib/ipc";
import type { ProfileData } from "../profile/gaps";
import { LIMITS } from "../profile/validate";
import { profileTitleOf, type CvDraft, type DraftEntry } from "./resolve";

export const OWN_TEXT_MAX = { headline: LIMITS.headline, summary: LIMITS.careerSummary, item: 500, title: 300 } as const;

/** Premier état d'un texte propre : celui du profil, à modifier. */
export const startFrom = (profileText: string | null): OwnText => ({ text: profileText ?? "", base: profileText ?? "" });

export const isStale = (own: OwnText, profileText: string | null) => own.base !== (profileText ?? "");

/** `null` : retour au texte du profil. */
export const setOwnText = (d: CvDraft, key: "headline" | "summary", own: OwnText | null): CvDraft => ({ ...d, texts: { ...d.texts, [key]: own } });

export function setItemText(d: CvDraft, kind: CvSectionKind, index: number, itemId: string, own: OwnText | null): CvDraft {
  const change = (e: DraftEntry): DraftEntry => {
    const at = e.itemTexts.findIndex((t) => t.itemId === itemId);
    const next: ItemText[] = own ? [{ itemId, text: own.text, base: own.base }] : [];
    return {
      ...e,
      itemTexts: at < 0 ? [...e.itemTexts, ...next] : [...e.itemTexts.slice(0, at), ...next, ...e.itemTexts.slice(at + 1)],
    };
  };
  return {
    ...d,
    sections: d.sections.map((s) => (s.kind === kind ? { ...s, entries: s.entries.map((e, i) => (i === index ? change(e) : e)) } : s)),
  };
}

/** Intitulé d'une entrée propre à ce CV (L29) ; `null` : retour à celui du profil. */
export const setEntryTitle = (d: CvDraft, kind: CvSectionKind, index: number, own: OwnText | null): CvDraft => ({
  ...d,
  sections: d.sections.map((s) => (s.kind === kind ? { ...s, entries: s.entries.map((e, i) => (i === index ? { ...e, titleText: own } : e)) } : s)),
});

/** Un texte propre vide ne s'enregistre pas : on l'écrit, ou on revient au profil. */
export const hasEmptyText = (d: CvDraft) =>
  [d.texts.headline, d.texts.summary, ...d.sections.flatMap((s) => s.entries.flatMap((e) => [...e.itemTexts, e.titleText]))].some(
    (t) => t !== null && t.text.trim() === "",
  );

/**
 * Textes affichés sur le CV qui sont encore ceux du profil (L29) : sur un CV
 * en anglais, ce sont ceux qu'il reste à écrire en anglais. Rien n'est
 * deviné sur leur langue : seule l'absence de texte propre est comptée.
 */
export function profileTextsShown(d: CvDraft, data: ProfileData): { headline: boolean; summary: boolean; titles: number; items: number } {
  const shown = d.sections.filter((s) => s.included);
  let titles = 0;
  let items = 0;
  for (const s of shown)
    for (const e of s.entries) {
      if (profileTitleOf(e, data) === null) continue;
      if (!e.titleText) titles += 1;
      if (e.sourceType !== "experience") continue;
      const source = data.experiences.find((x) => x.id === e.sourceId);
      items += (source?.items ?? []).filter((i) => !e.hiddenItems.includes(i.id) && !e.itemTexts.some((t) => t.itemId === i.id)).length;
    }
  return {
    headline: data.profile.headline !== null && d.texts.headline === null,
    summary: shown.some((s) => s.kind === "summary") && data.profile.careerSummary !== null && d.texts.summary === null,
    titles,
    items,
  };
}

/** Où se trouvent les textes propres, affichés sur ce CV, dont l'original a changé dans le profil. */
export function staleTexts(d: CvDraft, data: ProfileData): string[] {
  const out: string[] = [];
  if (d.texts.headline && isStale(d.texts.headline, data.profile.headline)) out.push("intitulé");
  if (d.texts.summary && d.sections.some((s) => s.kind === "summary" && s.included) && isStale(d.texts.summary, data.profile.careerSummary)) out.push("présentation");
  for (const s of d.sections.filter((x) => x.included))
    for (const e of s.entries) {
      const title = profileTitleOf(e, data);
      if (e.titleText && title !== null && isStale(e.titleText, title)) out.push(`l'intitulé « ${e.titleText.text} »`);
      if (e.sourceType !== "experience" || e.itemTexts.length === 0) continue;
      const source = data.experiences.find((x) => x.id === e.sourceId);
      const count = e.itemTexts.filter((t) => {
        const item = source?.items.find((i) => i.id === t.itemId);
        return item !== undefined && !e.hiddenItems.includes(item.id) && isStale(t, item.text);
      }).length;
      if (source && count > 0) out.push(count > 1 ? `${count} éléments de « ${source.title} »` : `un élément de « ${source.title} »`);
    }
  return out;
}
