/**
 * Vérifie le .docx produit à partir de la fixture fictive de 2 pages :
 * structure Word (styles, listes, liens, langue), absence d'éléments
 * gênants pour un ATS, et relecture du texte avec le même contrôle que le PDF.
 */
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { checkExtraction, expectedLinkTarget } from "../../core/ats/extraction";
import { CV_TEMPLATES, type CvRenderData, type CvTemplate } from "../ipc";
import { cvDocxBytes } from "./build";

const cv = JSON.parse(
  readFileSync(new URL("../../../tests/fixtures/cv-sample.json", import.meta.url), "utf8"),
) as CvRenderData;

async function unpack(data: CvRenderData) {
  const files = unzipSync(await cvDocxBytes(data));
  const read = (name: string) => {
    const f = files[name];
    if (!f) throw new Error(`partie absente : ${name}`);
    return strFromU8(f);
  };
  return { names: Object.keys(files), document: read("word/document.xml"), styles: read("word/styles.xml"), rels: read("word/_rels/document.xml.rels") };
}

const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Texte des paragraphes Word, dans l'ordre du document (lecture d'un ATS sur un .docx). */
function paragraphsText(documentXml: string): string {
  const paragraphs = documentXml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
  return paragraphs
    .map((p) =>
      (p.match(/<w:t(?: [^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>/g) ?? [])
        .map((t) => (t === "<w:tab/>" ? "\t" : decode(t.replace(/<[^>]+>/g, ""))))
        .join(""),
    )
    .join("\n");
}

const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("export DOCX", () => {
  it("contient les parties obligatoires d'un document Word", async () => {
    const { names } = await unpack(cv);
    expect(names).toEqual(expect.arrayContaining(["[Content_Types].xml", "word/document.xml", "word/styles.xml"]));
  });

  it("utilise les styles de titres Word et de vraies listes à puces", async () => {
    const { document } = await unpack(cv);
    expect(count(document, '<w:pStyle w:val="Heading1"/>')).toBe(1);
    expect(count(document, '<w:pStyle w:val="Heading2"/>')).toBe(cv.sections.length);
    const expectedBullets = cv.sections.reduce(
      (n, s) => n + (s.kind === "entries" ? s.entries.reduce((m, e) => m + e.bullets.length, 0) : s.kind === "list" ? s.items.length : 0),
      0,
    );
    expect(count(document, "<w:numPr>")).toBe(expectedBullets);
  });

  it("ne contient ni tableau, ni zone de texte, ni image (gênants pour un ATS)", async () => {
    const { document } = await unpack(cv);
    for (const tag of ["<w:tbl>", "<w:txbxContent", "<w:drawing", "<w:pict", "<w:object"]) {
      expect(document.includes(tag), tag).toBe(false);
    }
  });

  it("déclare la langue française et des liens externes cliquables", async () => {
    const { styles, rels } = await unpack(cv);
    expect(styles).toContain('w:val="fr-FR"');
    for (const c of cv.person.contacts) {
      const target = expectedLinkTarget(c);
      if (target) expect(rels).toContain(`Target="${target}" TargetMode="External"`);
    }
  });

  it("se relit comme le PDF : tout le texte, dans l'ordre, accents et liens intacts", async () => {
    const { document, rels } = await unpack(cv);
    const links = [...rels.matchAll(/Target="([^"]+)" TargetMode="External"/g)].map((m) => decode(m[1] ?? ""));
    const report = checkExtraction(cv, [{ text: paragraphsText(document), links }]);
    expect({
      missing: report.missing,
      outOfOrder: report.outOfOrder,
      accents: report.accentsAltered,
      spacing: report.spacingAltered,
      links: report.linksMissing,
    }).toEqual({ missing: [], outOfOrder: [], accents: [], spacing: [], links: [] });
    expect(report.contactsOnFirstPage).toEqual({ email: true, phone: true });
  });

  it("échappe les caractères spéciaux au lieu de casser le XML", async () => {
    const tricky: CvRenderData = { ...cv, person: { ...cv.person, name: `A & B <script> "C" 'D'` } };
    const { document } = await unpack(tricky);
    expect(paragraphsText(document)).toContain(`A & B <script> "C" 'D'`);
    expect(document).not.toContain("<script>");
  });
});

describe.each(CV_TEMPLATES)("export DOCX avec le modèle %s", (template) => {
  const data: CvRenderData = { ...cv, template };

  it("reste lisible par un ATS : une colonne, tout le texte dans l'ordre, liens intacts", async () => {
    const { document, rels } = await unpack(data);
    for (const tag of ["<w:tbl>", "<w:txbxContent", "<w:drawing", "<w:pict", "<w:object"]) {
      expect(document.includes(tag), tag).toBe(false);
    }
    const links = [...rels.matchAll(/Target="([^"]+)" TargetMode="External"/g)].map((m) => decode(m[1] ?? ""));
    const report = checkExtraction(data, [{ text: paragraphsText(document), links }]);
    expect({
      missing: report.missing,
      outOfOrder: report.outOfOrder,
      accents: report.accentsAltered,
      spacing: report.spacingAltered,
      links: report.linksMissing,
    }).toEqual({ missing: [], outOfOrder: [], accents: [], spacing: [], links: [] });
    expect(count(document, '<w:pStyle w:val="Heading2"/>')).toBe(cv.sections.length);
  });

  it("suit les réglages de mise en page : police avec empattements, espacement, saut de page", async () => {
    const base = await unpack(data);
    const [first, second] = data.sections;
    const tuned: CvRenderData = {
      ...data,
      layout: { ...data.layout, bodyFont: "serif", spacing: "airy" },
      sections: [first!, { ...second!, breakBefore: true }, ...data.sections.slice(2)],
    };
    const { document, styles } = await unpack(tuned);
    expect(styles).toContain('w:ascii="Cambria"');
    expect(styles).not.toContain('w:ascii="Calibri"');
    // Espacement aéré : 240 × 1,25 = 300 avant chaque titre de rubrique (style Titre 2).
    expect(base.styles).toContain('w:before="240"');
    expect(styles).toContain('w:before="300"');
    // Un seul saut de page, devant la deuxième rubrique.
    expect(document.match(/<w:pageBreakBefore\/>/g)).toHaveLength(1);
    expect(base.document).not.toContain("pageBreakBefore");
    const compact = await unpack({ ...data, layout: { ...data.layout, spacing: "compact" } });
    expect(compact.styles).toContain('w:before="192"');
  });

  it("applique les polices Office du modèle", async () => {
    const { styles } = await unpack(data);
    expect(styles).toContain('w:ascii="Calibri"');
    expect(styles.includes('w:ascii="Cambria"')).toBe(template === "modern" || template === "management");
  });
});

it("les modèles compacts mettent les compétences et langues sur une ligne", async () => {
  const lists = cv.sections.filter((s) => s.kind === "list");
  const items = lists.reduce((n, s) => n + s.items.length, 0);
  const bullets = async (template: CvTemplate) => count((await unpack({ ...cv, template })).document, "<w:numPr>");
  expect(items).toBeGreaterThan(lists.length); // la fixture a plusieurs éléments par liste
  expect((await bullets("ats_minimal")) - (await bullets("junior"))).toBe(items);
  expect(await bullets("modern")).toBe(await bullets("junior"));
});

// Écrit les .docx de la fixture pour une vérification manuelle dans Word : un par
// modèle, plus une variante « avec empattements, aéré, saut de page avant la 2e rubrique ».
// CV_DOCX_OUT=dossier npm test -- build.test
it.runIf(Boolean(process.env.CV_DOCX_OUT))("écrit les DOCX de la fixture (vérification manuelle)", async () => {
  const { writeFileSync } = await import("node:fs");
  const dir = process.env.CV_DOCX_OUT as string;
  for (const template of CV_TEMPLATES) writeFileSync(`${dir}/cv-${template}.docx`, await cvDocxBytes({ ...cv, template }));
  const sections = cv.sections.map((s, i) => (i === 1 ? { ...s, breakBefore: true } : s));
  writeFileSync(`${dir}/cv-reglages.docx`, await cvDocxBytes({ ...cv, layout: { ...cv.layout, bodyFont: "serif", spacing: "airy" }, sections }));
});
