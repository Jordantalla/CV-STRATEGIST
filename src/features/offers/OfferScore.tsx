import { useRef, useState, type FormEvent } from "react";
import { useLeaveGuard } from "../../app/useRoute";
import type { MatchResult } from "../../core/offers/match";
import { COEFFICIENT, CRITERIA, DEFAULT_WEIGHTS, scoreOffer, STATUS_VALUE, type Criterion, type Score } from "../../core/offers/score";
import { userMessage } from "../../lib/errors";
import { scoreWeights, type ScoreWeights } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { CRITERION_LABEL, MATCH_LABEL } from "./labels";

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const TH = "py-2 pr-2 text-left align-bottom text-sm font-semibold text-ink-muted last:pr-0";
const TD = "py-2 pr-2 align-top text-ink last:pr-0";
const NUM = "text-right tabular-nums";
const SUMMARY = "w-fit cursor-pointer text-accent underline underline-offset-2";
/** En dessous, une seule exigence change beaucoup le score. */
const FEW = 5;

/** Score indicatif (§4.5) : son calcul entier est visible et ses poids sont réglables. */
export function OfferScore({ results, weights, onWeights }: { results: MatchResult[]; weights: ScoreWeights; onWeights: (w: ScoreWeights) => void }) {
  const score = scoreOffer(results, weights);
  return (
    <Section id="offre-score" title="Score de compatibilité" description="Indicatif, calculé par cette application. Ce n'est ni une probabilité d'embauche, ni le score d'un ATS.">
      {/* `relative` : les textes masqués restent dans la zone qui défile. */}
      <div className="relative flex max-w-4xl flex-col gap-4">
        <Total score={score} />
        {score.value !== null && <Breakdown score={score} />}
        {score.value !== null && <Lines score={score} />}
        {score.counted > 0 && (
          <details open={score.value === null}>
            <summary className={SUMMARY}>Régler les pondérations</summary>
            <WeightsForm weights={weights} onWeights={onWeights} />
          </details>
        )}
      </div>
    </Section>
  );
}

function Total({ score }: { score: Score }) {
  if (score.value === null)
    return (
      <p className="max-w-[75ch] text-ink">
        {score.counted === 0
          ? "Pas de score : cette offre ne contient que des qualités, qui ne se mesurent pas."
          : "Pas de score : les critères demandés par cette offre ont tous un poids de 0. Réglez les pondérations ci-dessous."}
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ink">
        <span className="font-serif text-2xl font-semibold tabular-nums">{score.value}</span> sur 100
      </p>
      {score.best !== null && score.best > score.value && (
        <p className="text-ink">Jusqu'à {score.best} si tout ce qui est « à confirmer » se vérifie. En attendant, ces exigences ne rapportent aucun point.</p>
      )}
      {score.missing.length > 0 && (
        <Notice tone="warning">
          {score.missing.length > 1 ? `${score.missing.length} exigences obligatoires sont absentes` : "Une exigence obligatoire est absente"} de votre profil, quel que soit le score :{" "}
          {score.missing.join(", ")}.
        </Notice>
      )}
      {score.counted < FEW && (
        <Notice tone="info">
          {score.counted > 1 ? `Ce score repose sur ${score.counted} exigences seulement` : "Ce score repose sur une seule exigence"} : il est peu significatif.
        </Notice>
      )}
    </div>
  );
}

function Breakdown({ score }: { score: Score }) {
  const redistributed = score.criteria.filter((c) => c.max === 0 && c.weight > 0).map((c) => CRITERION_LABEL[c.criterion].toLowerCase());
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full border-collapse">
        <caption className="sr-only">Calcul du score par critère</caption>
        <thead>
          <tr className="border-b border-rule">
            <th scope="col" className={TH}>Critère</th>
            <th scope="col" className={`${TH} ${NUM}`}>Part</th>
            <th scope="col" className={`${TH} ${NUM}`}>Points</th>
            <th scope="col" className={`${TH} ${NUM}`}>Apport</th>
          </tr>
        </thead>
        <tbody>
          {score.criteria.map((c) => (
            <tr key={c.criterion} className="border-b border-rule">
              <th scope="row" className={`${TD} text-left font-normal break-words`}>{CRITERION_LABEL[c.criterion]}</th>
              {c.max === 0 ? (
                <td colSpan={3} className={`${TD} text-right text-sm text-ink-muted`}>Rien de demandé dans l'offre</td>
              ) : (
                <>
                  <td className={`${TD} ${NUM}`}>{nf.format(c.applied)} %</td>
                  <td className={`${TD} ${NUM}`}>{nf.format(c.points)} sur {nf.format(c.max)}</td>
                  <td className={`${TD} ${NUM}`}>{nf.format(c.contribution)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="max-w-[75ch] text-sm text-ink-muted">
        Part = poids du critère dans le score. Apport = part × points obtenus ÷ points possibles. Le score est la somme des apports, arrondie à l'entier inférieur.
        {redistributed.length > 0 && ` Critères sans exigence, dont le poids est réparti sur les autres : ${redistributed.join(", ")}.`}
        {score.uncounted > 0 && ` ${score.uncounted > 1 ? `${score.uncounted} qualités demandées ne comptent pas` : "Une qualité demandée ne compte pas"} : une qualité ne se mesure pas.`}
      </p>
    </div>
  );
}

function Lines({ score }: { score: Score }) {
  return (
    <details>
      <summary className={SUMMARY}>Voir les points, exigence par exigence</summary>
      <p className="mt-3 max-w-[75ch] text-sm text-ink-muted">
        Points = coefficient × valeur du résultat. Coefficient : obligatoire {COEFFICIENT.mandatory}, souhaitée ou à confirmer {COEFFICIENT.desired}, complémentaire{" "}
        {COEFFICIENT.complementary}. Valeur : directe {STATUS_VALUE.direct}, transférable ou partielle {nf.format(STATUS_VALUE.partial)}, à confirmer ou absente {STATUS_VALUE.absent}.
      </p>
      <table className="mt-3 w-full table-fixed border-collapse">
        <caption className="sr-only">Points par exigence</caption>
        <thead>
          <tr className="border-b border-rule">
            <th scope="col" className={TH}>Exigence</th>
            <th scope="col" className={`${TH} w-2/5`}>Résultat</th>
            <th scope="col" className={`${TH} ${NUM} w-24`}>Points</th>
          </tr>
        </thead>
        <tbody>
          {score.criteria.flatMap((c) =>
            c.lines.map((l, i) => (
              <tr key={`${c.criterion}-${i}`} className="border-b border-rule">
                <th scope="row" className={`${TD} text-left font-normal break-words`}>
                  {l.label} <span className="block text-sm text-ink-muted">{CRITERION_LABEL[c.criterion]}</span>
                </th>
                <td className={TD}>{MATCH_LABEL[l.status]}</td>
                <td className={`${TD} ${NUM}`}>
                  {nf.format(l.points)} sur {l.coefficient}
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </details>
  );
}

type Draft = Record<Criterion, string>;
const toDraft = (w: ScoreWeights) => Object.fromEntries(CRITERIA.map((c) => [c, String(w[c])])) as Draft;
const parse = (s: string) => (/^\d{1,3}$/.test(s.trim()) && Number(s) <= 100 ? Number(s) : null);

function WeightsForm({ weights, onWeights }: { weights: ScoreWeights; onWeights: (w: ScoreWeights) => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(weights));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const dirty = CRITERIA.some((c) => draft[c] !== String(weights[c]));
  useLeaveGuard(dirty);

  const values = CRITERIA.map((c) => parse(draft[c]));
  const total = values.reduce<number>((a, b) => a + (b ?? 0), 0);
  const change = (next: Draft) => {
    setDraft(next);
    setNotice(null);
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (values.includes(null)) {
      setShowErrors(true);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    if (total === 0) return setNotice({ ok: false, text: "Donnez un poids à au moins un critère." });
    setSaving(true);
    try {
      const saved = await scoreWeights.save(Object.fromEntries(CRITERIA.map((c, i) => [c, values[i]])) as ScoreWeights);
      setDraft(toDraft(saved));
      setShowErrors(false);
      onWeights(saved);
      setNotice({ ok: true, text: "Pondérations enregistrées. Le score est à jour." });
    } catch (error) {
      setNotice({ ok: false, text: userMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form ref={form} noValidate onSubmit={(e) => void save(e)} className="mt-3 flex flex-col gap-4">
      <p className="max-w-[75ch] text-sm text-ink-muted">Elles s'appliquent à toutes vos offres. Seul leur rapport compte : le total peut différer de 100.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        {CRITERIA.map((c) => (
          <TextField
            key={c}
            label={CRITERION_LABEL[c]}
            inputMode="numeric"
            maxLength={3}
            value={draft[c]}
            onChange={(e) => change({ ...draft, [c]: e.currentTarget.value })}
            error={showErrors && parse(draft[c]) === null ? "Entrez un nombre entier de 0 à 100." : null}
          />
        ))}
      </div>
      <p className="text-ink">
        Total : <span className="tabular-nums">{total}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" loading={saving} disabled={!dirty}>
          Enregistrer les pondérations
        </Button>
        <Button variant="tertiary" onClick={() => change(toDraft(DEFAULT_WEIGHTS))}>
          Reprendre les valeurs conseillées
        </Button>
      </div>
      <div role="status">{notice?.ok && <Notice tone="success">{notice.text}</Notice>}</div>
      {notice && !notice.ok && (
        <Notice tone="danger" role="alert">
          {notice.text}
        </Notice>
      )}
    </form>
  );
}
