/**
 * Export DOCX (cahier des charges §7.2, décision A1) : même contenu et même
 * structure que le PDF, mise en forme proche mais adaptée à Word.
 *
 * Choix favorables aux ATS et à la modification dans Word :
 * - styles natifs « Titre 1 » (nom) et « Titre 2 » (rubriques) ;
 * - vraies listes à puces Word ;
 * - aucun tableau, aucune zone de texte, aucune image : la période est alignée
 *   à droite par une tabulation ;
 * - langue du document déclarée (fr-FR / en-GB) pour la correction orthographique.
 *
 * Modèles (D-022) : le document Word garde toujours une seule colonne, même
 * pour « Professionnel moderne » ; chaque modèle y change les polices, les
 * couleurs, l'alignement de l'en-tête et la présentation des listes courtes.
 * Les polices sont celles d'Office (Calibri, Cambria), installées partout où
 * Word l'est : Source Sans 3 et Libertinus, embarquées dans le PDF, ne le sont pas.
 *
 * Mise en page (L8, L10) : taille, marges et couleur comme le PDF ; police du
 * texte « avec empattements » → Cambria ; espacement serré / aéré appliqué aux
 * espaces entre paragraphes avec le même facteur que les modèles Typst ;
 * « commencer sur une nouvelle page » → saut de page Word avant la rubrique.
 */
import {
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  AlignmentType,
  TabStopType,
  TextRun,
  type ParagraphChild,
} from "docx";
import { expectedLinkTarget } from "../../core/ats/extraction";
import type { CvEntry, CvRenderData, CvTemplate } from "../ipc";

const TWIPS_PER_MM = 1440 / 25.4;
const A4 = { width: 11906, height: 16838 }; // en twips
const MUTED = "57606A";

interface WordStyle {
  body: string;
  heading: string;
  /** Nom, titre et coordonnées centrés. */
  centered: boolean;
  /** Titre visé en couleur d'accent. */
  accentHeadline: boolean;
  /** Filet sous les titres de rubrique : couleur d'accent si absent. */
  rule?: string;
  /** Compétences et langues sur une ligne, séparées par « · », plutôt qu'en puces. */
  inlineLists: boolean;
}

const WORD_STYLE: Record<CvTemplate, WordStyle> = {
  ats_minimal: { body: "Calibri", heading: "Calibri", centered: false, accentHeadline: false, inlineLists: false },
  modern: { body: "Calibri", heading: "Cambria", centered: false, accentHeadline: true, rule: "C9CFD5", inlineLists: true },
  junior: { body: "Calibri", heading: "Calibri", centered: true, accentHeadline: true, rule: "D5DAE0", inlineLists: true },
  technical: { body: "Calibri", heading: "Calibri", centered: false, accentHeadline: false, inlineLists: true },
  management: { body: "Calibri", heading: "Cambria", centered: false, accentHeadline: false, inlineLists: false },
  experienced: { body: "Calibri", heading: "Calibri", centered: false, accentHeadline: false, inlineLists: false },
  international: { body: "Calibri", heading: "Calibri", centered: false, accentHeadline: false, inlineLists: false },
};

/** Même facteur que `space-factor` dans templates/common.typ. */
const SPACE_FACTOR = { compact: 0.8, normal: 1, airy: 1.25 } as const;

const twips = (mm: number) => Math.round(mm * TWIPS_PER_MM);
const halfPoints = (pt: number) => Math.round(pt * 2);

function contactRuns(contacts: string[]): ParagraphChild[] {
  const runs: ParagraphChild[] = [];
  contacts.forEach((c, i) => {
    // Espace insécable avant le séparateur : « · » reste avec la coordonnée
    // précédente et ne commence jamais une ligne seul.
    if (i > 0) runs.push(new TextRun({ text: "\u00a0· ", color: MUTED }));
    const target = expectedLinkTarget(c);
    runs.push(
      target
        ? new ExternalHyperlink({ link: target, children: [new TextRun({ text: c, style: "Hyperlink" })] })
        : new TextRun({ text: c, color: MUTED }),
    );
  });
  return runs;
}

function entryParagraphs(e: CvEntry, rightTab: number, sp: (twentieths: number) => number): Paragraph[] {
  const header = new Paragraph({
    keepNext: true,
    spacing: { before: sp(120), after: 0 },
    tabStops: [{ type: TabStopType.RIGHT, position: rightTab }],
    children: [
      new TextRun({ text: e.title, bold: true }),
      ...(e.org ? [new TextRun({ text: ` — ${e.org}` })] : []),
      ...(e.period ? [new TextRun({ text: `\t${e.period}`, color: MUTED })] : []),
    ],
  });
  const place = e.place
    ? [new Paragraph({ keepNext: e.bullets.length > 0, spacing: { after: 0 }, children: [new TextRun({ text: e.place, color: MUTED })] })]
    : [];
  const bullets = e.bullets.map((b) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 0 }, text: b }));
  return [header, ...place, ...bullets];
}

export function buildCvDocx(cv: CvRenderData): Document {
  const margin = twips(cv.layout.marginMm);
  const rightTab = A4.width - 2 * margin;
  const accent = cv.layout.accent.replace("#", "").toUpperCase();
  const lang = cv.lang === "fr" ? "fr-FR" : "en-GB";
  const base = WORD_STYLE[cv.template ?? "ats_minimal"];
  const style = cv.layout.bodyFont === "serif" ? { ...base, body: "Cambria", heading: "Cambria" } : base;
  const factor = SPACE_FACTOR[cv.layout.spacing ?? "normal"];
  const sp = (twentieths: number) => Math.round(twentieths * factor);
  const align = style.centered ? { alignment: AlignmentType.CENTER } : {};

  const body: Paragraph[] = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, ...align, children: [new TextRun(cv.person.name)] }),
  ];
  if (cv.person.headline) {
    body.push(
      new Paragraph({
        spacing: { after: sp(60) },
        ...align,
        children: [
          new TextRun({
            text: cv.person.headline,
            size: halfPoints(cv.layout.fontSize * 1.15),
            ...(style.accentHeadline ? { color: accent } : {}),
          }),
        ],
      }),
    );
  }
  if (cv.person.contacts.length > 0) {
    body.push(new Paragraph({ spacing: { after: sp(120) }, ...align, children: contactRuns(cv.person.contacts) }));
  }

  for (const s of cv.sections) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, ...(s.breakBefore ? { pageBreakBefore: true } : {}), children: [new TextRun(s.title)] }));
    if (s.kind === "text") {
      if (s.text.trim()) body.push(new Paragraph({ text: s.text }));
    } else if (s.kind === "entries") {
      for (const e of s.entries) body.push(...entryParagraphs(e, rightTab, sp));
    } else if (style.inlineLists) {
      if (s.items.length > 0) body.push(new Paragraph({ text: s.items.join("\u00a0· ") }));
    } else {
      for (const item of s.items) body.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 0 }, text: item }));
    }
  }

  return new Document({
    creator: cv.person.name,
    title: `${cv.person.name} — CV`,
    styles: {
      default: {
        document: {
          run: { font: style.body, size: halfPoints(cv.layout.fontSize), language: { value: lang } },
          paragraph: { spacing: { after: sp(80), line: 264 } },
        },
        heading1: {
          run: { font: style.heading, size: halfPoints(cv.layout.fontSize * 2), bold: true, color: "1F2328" },
          paragraph: { spacing: { after: sp(40) } },
        },
        heading2: {
          run: { font: style.heading, size: halfPoints(cv.layout.fontSize * 1.15), bold: true, color: accent },
          paragraph: {
            keepNext: true,
            spacing: { before: sp(240), after: sp(80) },
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: style.rule ?? accent, space: 2 } },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: A4.width, height: A4.height },
            margin: { top: margin, right: margin, bottom: margin, left: margin },
          },
        },
        children: body,
      },
    ],
  });
}

/** Octets du fichier .docx. */
export async function cvDocxBytes(cv: CvRenderData): Promise<Uint8Array> {
  return new Uint8Array(await Packer.toArrayBuffer(buildCvDocx(cv)));
}

