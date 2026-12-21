/** Lecture et mesure du corpus d'offres fictives (tests/fixtures/offers), pour les tests seulement. */
import type { Importance, RequirementCategory } from "../../lib/ipc";
import { analyzeOffer, foldSame, guessTitle, type OfferAnalysis } from "./analyze";

const IMPORTANCE: Record<string, Importance> = { M: "mandatory", D: "desired", C: "complementary", "?": "to_confirm" };

export interface ExpectedOffer {
  id: string;
  text: string;
  fields: Record<string, string>;
  requirements: { importance: Importance; category: RequirementCategory; label: string }[];
}

export function parseCorpus(raw: string): ExpectedOffer[] {
  return raw
    .replace(/\r\n/g, "\n")
    .split(/^=== /m)
    .slice(1)
    .map((block) => {
      const cut = block.indexOf("\n---\n");
      const [id = "", ...head] = block.slice(0, cut).split("\n");
      const offer: ExpectedOffer = { id, text: block.slice(cut + 5).trim(), fields: {}, requirements: [] };
      for (const line of head) {
        const req = /^([MDC?]) (\w+) (.+)$/.exec(line);
        const field = /^(\w+):\s*(.*)$/.exec(line);
        if (req?.[1] && req[2] && req[3])
          offer.requirements.push({ importance: IMPORTANCE[req[1]] ?? "to_confirm", category: req[2] as RequirementCategory, label: req[3] });
        else if (field?.[1]) offer.fields[field[1]] = field[2] ?? "";
        else throw new Error(`Corpus illisible : ${line}`);
      }
      return offer;
    });
}

/** Mesures d'une série d'offres, avec la liste des écarts pour les comprendre. */
export function measure(offers: ExpectedOffer[]) {
  const total = { expected: 0, found: 0, extra: 0, importanceOk: 0, wrongClaims: 0, fields: 0, fieldsOk: 0, missions: 0, missionsOk: 0 };
  const gaps: string[] = [];
  for (const o of offers) {
    const a: OfferAnalysis = analyzeOffer(o.text, guessTitle(o.text) ?? "");
    const got = a.requirements.filter((r) => r.category !== "mission");
    const used = new Set<number>();
    for (const e of o.requirements) {
      total.expected += 1;
      const i = got.findIndex((r, n) => !used.has(n) && r.category === e.category && foldSame(r.label).startsWith(foldSame(e.label)));
      const r = got[i];
      if (!r) {
        gaps.push(`${o.id} manque ${e.category} ${e.label}`);
        continue;
      }
      used.add(i);
      total.found += 1;
      if (r.importance === e.importance) total.importanceOk += 1;
      else {
        // Affirmer à tort est plus grave que demander confirmation.
        if (r.importance !== "to_confirm") total.wrongClaims += 1;
        gaps.push(`${o.id} importance ${e.label} : ${r.importance ?? "aucune"} au lieu de ${e.importance}`);
      }
    }
    got.forEach((r, n) => {
      if (used.has(n)) return;
      total.extra += 1;
      gaps.push(`${o.id} en trop ${r.category} ${r.label}`);
    });
    const values: Record<string, string> = {
      company: a.company?.value ?? "",
      location: a.location?.value ?? "",
      contract: a.contractType?.value ?? "",
      level: a.experienceLevel?.value ?? "",
    };
    for (const [key, value] of Object.entries(values)) {
      total.fields += 1;
      const expected = o.fields[key] ?? "";
      // « Montpellier (34) » pour « Montpellier » : même lieu, plus précis.
      if (value === expected || (key === "location" && expected !== "" && value.startsWith(`${expected} (`))) total.fieldsOk += 1;
      else gaps.push(`${o.id} ${key} : « ${value} » au lieu de « ${expected} »`);
    }
    const missions = a.requirements.length - got.length;
    total.missions += 1;
    if (missions === Number(o.fields.missions)) total.missionsOk += 1;
    else gaps.push(`${o.id} missions : ${missions} au lieu de ${o.fields.missions ?? "?"}`);
  }
  return { ...total, gaps };
}
