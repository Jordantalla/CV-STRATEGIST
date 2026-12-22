/**
 * Différences entre deux états d'un CV (L22, D-038) : deux versions, ou une
 * version et le CV en cours. La comparaison porte sur ce qui s'affiche (le
 * contenu résolu), pas sur l'état interne : c'est ce que le recruteur a lu.
 * Chaque différence est un mot (« Ajouté », « Retiré »…) avant d'être une
 * couleur. Module pur, testé à part.
 */
import type { CvRenderData, CvSaveInput, CvSectionKind } from "../../lib/ipc";
import { pairSections } from "../ats/structure";
import { BODY_FONT_LABEL, SPACING_LABEL } from "./layout";
import { SECTION_LABEL } from "./resolve";
import { templateInfo } from "./templates";

export type ChangeKind = "added" | "removed" | "changed" | "moved";

export interface Change {
  change: ChangeKind;
  /** Ce qui a changé (« Taille du texte », « Technicien support — Société fictive »). */
  label: string;
  before?: string;
  after?: string;
  /** Détail d'une entrée modifiée (dates, lignes ajoutées ou retirées). */
  details?: Change[];
}

export interface SectionDiff {
  kind: CvSectionKind;
  /** Titre affiché après, à défaut avant. */
  title: string;
  /** `changed` : présente des deux côtés, contenu différent. */
  status: "added" | "removed" | "changed";
  changes: Change[];
}

export interface CvDiff {
  same: boolean;
  identity: Change[];
  layout: Change[];
  /** Ordre des rubriques, s'il a changé (rubriques présentes des deux côtés). */
  order: { before: string[]; after: string[] } | null;
  sections: SectionDiff[];
}

export interface CvSide {
  state: Pick<CvSaveInput, "template" | "sections">;
  render: CvRenderData;
}

type Shown = { kind: CvSectionKind; title: string; section: CvRenderData["sections"][number] };

/** Rubriques affichées, avec leur nature. */
function shown(side: CvSide): Shown[] {
  return pairSections(side.state, side.render).flatMap((p) => (p.rendered ? [{ kind: p.kind, title: p.title, section: p.rendered }] : []));
}

/**
 * Les éléments communs aux deux listes ont-ils changé d'ordre ? Oui si la plus
 * longue suite commune, dans l'ordre, est plus courte que leurs éléments
 * communs (doublons compris) : un retrait seul ne déplace rien.
 */
function reordered(before: readonly string[], after: readonly string[]): boolean {
  const left = [...before];
  let common = 0;
  for (const x of after) {
    const at = left.indexOf(x);
    if (at >= 0) {
      left.splice(at, 1);
      common += 1;
    }
  }
  let row = new Array<number>(after.length + 1).fill(0);
  for (const x of before) {
    const next = [0];
    for (let j = 0; j < after.length; j++) next.push(x === after[j] ? (row[j] ?? 0) + 1 : Math.max(row[j + 1] ?? 0, next[j] ?? 0));
    row = next;
  }
  return (row[after.length] ?? 0) < common;
}

/** Ajouts et retraits entre deux listes de lignes (doublons comptés). */
function lines(before: readonly string[], after: readonly string[], what: string): Change[] {
  const left = [...before];
  const added: Change[] = [];
  for (const line of after) {
    const at = left.indexOf(line);
    if (at >= 0) left.splice(at, 1);
    else added.push({ change: "added", label: line });
  }
  const changes: Change[] = [...left.map((line): Change => ({ change: "removed", label: line })), ...added];
  if (reordered(before, after)) changes.push({ change: "moved", label: `Ordre ${what} modifié` });
  return changes;
}

function value(changes: Change[], label: string, before: string, after: string) {
  if (before !== after) changes.push({ change: "changed", label, before, after });
}

type Entry = Extract<CvRenderData["sections"][number], { kind: "entries" }>["entries"][number];
const entryName = (e: Entry) => (e.org ? `${e.title} — ${e.org}` : e.title);

function entries(before: Entry[], after: Entry[]): Change[] {
  const past = new Map(before.map((e) => [entryName(e), e]));
  const now = new Set(after.map(entryName));
  const changes: Change[] = before.filter((e) => !now.has(entryName(e))).map((e): Change => ({ change: "removed", label: entryName(e) }));
  for (const e of after) {
    const old = past.get(entryName(e));
    if (!old) {
      changes.push({ change: "added", label: entryName(e) });
      continue;
    }
    const details: Change[] = [];
    value(details, "Dates", old.period || "aucune", e.period || "aucune");
    value(details, "Lieu", old.place ?? "aucun", e.place ?? "aucun");
    details.push(...lines(old.bullets, e.bullets, "des lignes"));
    if (details.length > 0) changes.push({ change: "changed", label: entryName(e), details });
  }
  if (reordered(before.map(entryName), after.map(entryName))) changes.push({ change: "moved", label: "Ordre des entrées modifié" });
  return changes;
}

function content(a: Shown["section"], b: Shown["section"]): Change[] {
  if (a.kind === "text" && b.kind === "text") return a.text === b.text ? [] : [{ change: "changed", label: "Texte", before: a.text, after: b.text }];
  if (a.kind === "list" && b.kind === "list") return lines(a.items, b.items, "des éléments");
  if (a.kind === "entries" && b.kind === "entries") return entries(a.entries, b.entries);
  return [{ change: "changed", label: "Présentation de la rubrique" }];
}

const pt = (n: number) => `${String(n).replace(".", ",")} pt`;

function layout(a: CvSide, b: CvSide): Change[] {
  const changes: Change[] = [];
  const [x, y] = [a.render.layout, b.render.layout];
  value(changes, "Modèle", templateInfo(a.state.template).name, templateInfo(b.state.template).name);
  value(changes, "Taille du texte", pt(x.fontSize), pt(y.fontSize));
  value(changes, "Marges", `${x.marginMm} mm`, `${y.marginMm} mm`);
  value(changes, "Couleur des titres", x.accent.toUpperCase(), y.accent.toUpperCase());
  value(changes, "Police", BODY_FONT_LABEL[x.bodyFont ?? "sans"], BODY_FONT_LABEL[y.bodyFont ?? "sans"]);
  value(changes, "Espacement", SPACING_LABEL[x.spacing ?? "normal"], SPACING_LABEL[y.spacing ?? "normal"]);
  value(changes, "Pages au maximum", String(x.maxPages), String(y.maxPages));
  return changes;
}

export function compareCv(a: CvSide, b: CvSide): CvDiff {
  const identity: Change[] = [];
  value(identity, "Nom", a.render.person.name, b.render.person.name);
  value(identity, "Intitulé", a.render.person.headline ?? "aucun", b.render.person.headline ?? "aucun");
  identity.push(...lines(a.render.person.contacts, b.render.person.contacts, "des coordonnées"));

  const [before, after] = [shown(a), shown(b)];
  const past = new Map(before.map((s) => [s.kind, s]));
  const kinds = new Set(after.map((s) => s.kind));
  const sections: SectionDiff[] = before.filter((s) => !kinds.has(s.kind)).map((s) => ({ kind: s.kind, title: s.title, status: "removed", changes: [] }));
  for (const s of after) {
    const old = past.get(s.kind);
    if (!old) {
      sections.push({ kind: s.kind, title: s.title, status: "added", changes: [] });
      continue;
    }
    const changes: Change[] = [];
    value(changes, "Titre", old.title, s.title);
    if (Boolean(old.section.breakBefore) !== Boolean(s.section.breakBefore))
      changes.push({ change: "changed", label: "Saut de page avant la rubrique", before: old.section.breakBefore ? "oui" : "non", after: s.section.breakBefore ? "oui" : "non" });
    changes.push(...content(old.section, s.section));
    if (changes.length > 0) sections.push({ kind: s.kind, title: s.title, status: "changed", changes });
  }
  const label = (s: Shown) => SECTION_LABEL[s.kind];
  const order = reordered(before.map((s) => s.kind), after.map((s) => s.kind)) ? { before: before.filter((s) => kinds.has(s.kind)).map(label), after: after.filter((s) => past.has(s.kind)).map(label) } : null;
  const diffLayout = layout(a, b);
  return { same: identity.length + diffLayout.length + sections.length === 0 && order === null, identity, layout: diffLayout, order, sections };
}

/** Nombre de différences, pour le résumé (le détail d'une entrée compte une fois). */
export const changeCount = (d: CvDiff) => d.identity.length + d.layout.length + (d.order ? 1 : 0) + d.sections.reduce((n, s) => n + Math.max(1, s.changes.length), 0);
