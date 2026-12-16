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
 */
import {
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
  type ParagraphChild,
} from "docx";
import { expectedLinkTarget } from "../../core/ats/extraction";
import type { CvEntry, CvRenderData } from "../ipc";

const TWIPS_PER_MM = 1440 / 25.4;
const A4 = { width: 11906, height: 16838 }; // en twips
/** Police répandue (installée avec Office) : le DOCX reste fidèle sur un autre poste. */
const FONT = "Cambria";
const MUTED = "57606A";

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

function entryParagraphs(e: CvEntry, rightTab: number): Paragraph[] {
  const header = new Paragraph({
    keepNext: true,
    spacing: { before: 120, after: 0 },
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

  const body: Paragraph[] = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(cv.person.name)] }),
  ];
  if (cv.person.headline) {
    body.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: cv.person.headline, size: halfPoints(cv.layout.fontSize * 1.15) })] }));
  }
  if (cv.person.contacts.length > 0) {
    body.push(new Paragraph({ spacing: { after: 120 }, children: contactRuns(cv.person.contacts) }));
  }

  for (const s of cv.sections) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(s.title)] }));
    if (s.kind === "text") {
      if (s.text.trim()) body.push(new Paragraph({ text: s.text }));
    } else if (s.kind === "entries") {
      for (const e of s.entries) body.push(...entryParagraphs(e, rightTab));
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
          run: { font: FONT, size: halfPoints(cv.layout.fontSize), language: { value: lang } },
          paragraph: { spacing: { after: 80, line: 264 } },
        },
        heading1: {
          run: { font: FONT, size: halfPoints(cv.layout.fontSize * 2), bold: true, color: "1F2328" },
          paragraph: { spacing: { after: 40 } },
        },
        heading2: {
          run: { font: FONT, size: halfPoints(cv.layout.fontSize * 1.15), bold: true, color: accent },
          paragraph: {
            keepNext: true,
            spacing: { before: 240, after: 80 },
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: accent, space: 2 } },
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

