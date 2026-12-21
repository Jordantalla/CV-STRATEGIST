/**
 * Score de compatibilité (L18, §4.5) : indicatif, sur 100, refaisable à la main.
 *
 * - Chaque exigence rapporte `coefficient × valeur du résultat`.
 * - Un critère vaut `points obtenus / points possibles`.
 * - Le score est la moyenne des critères, pondérée par leur poids. Un critère
 *   sans exigence dans l'offre est retiré : son poids se répartit sur les autres.
 * - Le total est arrondi à l'entier inférieur, jamais en faveur du candidat.
 *
 * Ce n'est ni une probabilité d'embauche, ni le score d'un ATS.
 */
import type { Importance, RequirementCategory, ScoreWeights } from "../../lib/ipc";
import type { MatchResult, MatchStatus } from "./match";

export const CRITERIA = ["skills", "experience", "education", "tools", "certifications", "languages"] as const satisfies readonly (keyof ScoreWeights)[];
export type Criterion = (typeof CRITERIA)[number];

/** Pondérations indicatives du cahier des charges. */
export const DEFAULT_WEIGHTS: ScoreWeights = { skills: 30, experience: 25, education: 15, tools: 15, certifications: 10, languages: 5 };

/** `null` : ne compte pas. Une qualité ou une mission ne se prouve pas par règles. */
const CRITERION_OF: Record<RequirementCategory, Criterion | null> = {
  skill: "skills",
  experience: "experience",
  degree: "education",
  tool: "tools",
  technology: "tools",
  certification: "certifications",
  language: "languages",
  quality: null,
  mission: null,
};

export const COEFFICIENT: Record<Importance, number> = { mandatory: 3, desired: 2, to_confirm: 2, complementary: 1 };
/** « À confirmer » ne rapporte rien : le doute n'augmente pas le score. */
export const STATUS_VALUE: Record<MatchStatus, number> = { direct: 1, transferable: 0.5, partial: 0.5, to_confirm: 0, absent: 0 };

export interface ScoreLine {
  label: string;
  status: MatchStatus;
  coefficient: number;
  points: number;
}

export interface CriterionScore {
  criterion: Criterion;
  /** Poids réglé par l'utilisateur. */
  weight: number;
  /** Part réelle dans le score, en % ; 0 si l'offre ne demande rien ici. */
  applied: number;
  points: number;
  max: number;
  /** Points apportés au score sur 100. */
  contribution: number;
  lines: ScoreLine[];
}

export interface Score {
  /** `null` : aucune exigence comptée, ou poids nuls. */
  value: number | null;
  /** Score si tout ce qui est « à confirmer » se vérifiait entièrement. */
  best: number | null;
  criteria: CriterionScore[];
  /** Nombre d'exigences comptées. */
  counted: number;
  /** Qualités, laissées hors du calcul. */
  uncounted: number;
  /** Obligatoires absentes : à rappeler à côté du score. */
  missing: string[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
/** Marge pour les divisions qui tombent juste (3 × 33,33…). */
const floor = (value: number) => Math.floor(value + 1e-9);

export function scoreOffer(results: readonly MatchResult[], weights: ScoreWeights): Score {
  const groups = CRITERIA.map((criterion) => {
    const lines = results
      .filter((r) => CRITERION_OF[r.requirement.category] === criterion)
      .map((r): ScoreLine => {
        const coefficient = COEFFICIENT[r.requirement.importance ?? "to_confirm"];
        return { label: r.requirement.label, status: r.status, coefficient, points: coefficient * STATUS_VALUE[r.status] };
      });
    const doubt = sum(lines.filter((l) => l.status === "to_confirm").map((l) => l.coefficient));
    return { criterion, weight: weights[criterion], lines, points: sum(lines.map((l) => l.points)), max: sum(lines.map((l) => l.coefficient)), doubt };
  });
  const used = sum(groups.filter((g) => g.max > 0).map((g) => g.weight));
  const total = (points: (g: (typeof groups)[number]) => number) =>
    used === 0 ? null : floor((100 * sum(groups.filter((g) => g.max > 0).map((g) => (g.weight * points(g)) / g.max))) / used);

  const counted = sum(groups.map((g) => g.lines.length));
  return {
    value: total((g) => g.points),
    best: total((g) => g.points + g.doubt),
    criteria: groups.map(({ criterion, weight, lines, points, max }) => {
      const applied = max > 0 && used > 0 ? (100 * weight) / used : 0;
      return { criterion, weight, applied, points, max, contribution: max > 0 ? (applied * points) / max : 0, lines };
    }),
    counted,
    uncounted: results.length - counted,
    missing: results.filter((r) => r.requirement.importance === "mandatory" && r.status === "absent").map((r) => r.requirement.label),
  };
}
