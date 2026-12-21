import { CircleAlert, CircleCheck, CircleDashed, CircleHelp, CircleX, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { hrefOf, offerHref, targetedHref } from "../../app/routing";
import { matchOffer, type MatchReport, type MatchResult, type MatchStatus, type ProfileElement } from "../../core/offers/match";
import { DEFAULT_WEIGHTS } from "../../core/offers/score";
import { RUBRIC_LABEL, RUBRIC_ROUTE, type ProfileData } from "../../core/profile/gaps";
import { userMessage } from "../../lib/errors";
import { CommandError, jobOffers, NativeUnavailableError, scoreWeights, type OfferReview, type ScoreWeights } from "../../lib/ipc";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { EmptyState, PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { loadProfileData } from "../profile/profileData";
import { OfferScore } from "./OfferScore";
import { CATEGORY_LABEL, IMPORTANCE_LABEL, MATCH_LABEL, matchSummary, thisMonth } from "./labels";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; review: OfferReview; data: ProfileData; weights: ScoreWeights }
  | { kind: "not-found" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

async function load(id: string): Promise<Load> {
  try {
    const [review, data, weights] = await Promise.all([jobOffers.review(id), loadProfileData(), scoreWeights.get()]);
    return { kind: "ready", review, data, weights: weights ?? DEFAULT_WEIGHTS };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    if (error instanceof CommandError && error.payload.kind === "not_found") return { kind: "not-found" };
    return { kind: "error", message: userMessage(error) };
  }
}

const LINK = "text-accent underline underline-offset-2";
const TITLE = "Correspondance avec mon profil";

/** Rapport de correspondance (§4.5) : ce que le profil couvre pour une offre, avec les preuves. */
export function OfferMatchPage({ id }: { id: string }) {
  const [state, setState] = useState<Load>({ kind: "loading" });
  useEffect(() => {
    let cancelled = false;
    void load(id).then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const back = (
    <a href={hrefOf("offres")} className={LINK}>
      Toutes mes offres
    </a>
  );
  switch (state.kind) {
    case "loading":
      return (
        <>
          <PageHeader title={TITLE} actions={back} />
          <p className="mt-6 text-ink-muted">Comparaison en cours…</p>
        </>
      );
    case "unavailable":
      return (
        <>
          <PageHeader title={TITLE} actions={back} />
          <DesktopOnly />
        </>
      );
    case "not-found":
      return <PageHeader title="Offre introuvable" description="Cette offre n'existe plus : elle a peut-être été supprimée." actions={back} />;
    case "error":
      return (
        <>
          <PageHeader title={TITLE} actions={back} />
          <Notice tone="danger" variant="block" className="mt-6" role="alert">
            {state.message}
          </Notice>
        </>
      );
    case "ready":
      return <Report id={id} review={state.review} data={state.data} initialWeights={state.weights} back={back} />;
  }
}

function Report({ id, review, data, initialWeights, back }: { id: string; review: OfferReview; data: ProfileData; initialWeights: ScoreWeights; back: ReactNode }) {
  const [weights, setWeights] = useState(initialWeights);
  const { offer, requirements } = review;
  const report = useMemo(() => matchOffer(data, requirements, offer.title, thisMonth()), [data, requirements, offer.title]);
  const actions = (
    <>
      <a href={offerHref(id)} className={LINK}>
        Exigences de l'offre
      </a>
      <span aria-hidden="true" className="text-ink-muted">
        ·
      </span>
      {back}
    </>
  );
  const header = <PageHeader title={`Correspondance : ${offer.title}`} description="Ce que votre profil couvre dans cette offre, avec la preuve de chaque résultat." actions={actions} />;

  if (report.results.length === 0)
    return (
      <>
        {header}
        <div className="mt-6">
          <EmptyState
            title={offer.reviewedAt === null ? "Les exigences de cette offre ne sont pas encore vérifiées." : "Aucune exigence retenue pour cette offre."}
            action={
              <a href={offerHref(id)} className={LINK}>
                {offer.reviewedAt === null ? "Vérifier les exigences" : "Ajouter des exigences"}
              </a>
            }
          >
            La comparaison part des exigences que vous avez vérifiées.
          </EmptyState>
        </div>
      </>
    );

  return (
    <>
      {header}
      <div className="mt-6">
        <PageBody>
          <div className="flex flex-col gap-3">
            {offer.reviewStale && (
              <Notice tone="warning" variant="block">
                Le texte de l'offre a changé depuis la vérification des exigences : ce rapport porte sur l'ancien texte.{" "}
                <a href={offerHref(id)} className="underline">
                  Vérifier à nouveau
                </a>
              </Notice>
            )}
            <p className="text-ink">{matchSummary(report.counts)}</p>
            <p className="max-w-[75ch] text-sm text-ink-muted">
              Comparaison automatique, par règles, entre les exigences vérifiées et votre profil actuel. Elle ne dit rien de vos chances d'être retenu. Une compétence
              absente de votre profil est comptée absente, même si vous l'avez.
            </p>
          </div>
          <Missing report={report} />
          <OfferScore results={report.results} weights={weights} onWeights={setWeights} />
          <Results report={report} />
          <Elements report={report} />
          <Advice report={report} />
          <Section
            id="offre-cv"
            title="Préparer un CV pour cette offre"
            description="Des propositions tirées de cette correspondance, à accepter ou refuser une par une. Vous choisissez ce que le CV montre ; rien n'est inventé."
          >
            <a href={targetedHref(id)} className={LINK}>
              Préparer le CV
            </a>
          </Section>
        </PageBody>
      </div>
    </>
  );
}

const mandatory = (r: MatchResult) => r.requirement.importance === "mandatory";

/** Toujours en tête, avant le score : un bon total ne doit pas cacher un manque obligatoire. */
function Missing({ report }: { report: MatchReport }) {
  const missing = report.results.filter((r) => mandatory(r) && r.status === "absent");
  if (missing.length > 0)
    return (
      <Section id="offre-manques" title={`Obligatoires et absentes de votre profil (${missing.length})`} description="Ces manques comptent, même si le reste correspond.">
        <ResultList label="Exigences obligatoires absentes" results={missing} />
      </Section>
    );
  if (!report.results.some(mandatory)) return null;
  return <Notice tone="info">Aucune exigence obligatoire n'est absente de votre profil. Lisez tout de même celles qui restent partielles ou à confirmer.</Notice>;
}

function Results({ report }: { report: MatchReport }) {
  const direct = report.results.filter((r) => r.status === "direct");
  const between = report.results.filter((r) => r.status !== "direct" && r.status !== "absent");
  const others = report.results.filter((r) => !mandatory(r) && r.status === "absent");
  return (
    <>
      {direct.length > 0 && (
        <Section id="offre-forts" title={`Points forts (${direct.length})`} description="Exigences documentées par une expérience, un projet, un diplôme ou une certification.">
          <ResultList label="Points forts" results={direct} />
        </Section>
      )}
      {between.length > 0 && (
        <Section id="offre-renforcer" title={`À renforcer ou à confirmer (${between.length})`} description="Couvertes en partie, par une expérience proche, ou impossibles à juger avec le profil actuel.">
          <ResultList label="À renforcer ou à confirmer" results={between} />
        </Section>
      )}
      {others.length > 0 && (
        <Section id="offre-absentes" title={`Autres absences (${others.length})`} description="Exigences que l'offre ne présente pas comme obligatoires.">
          <ResultList label="Autres absences" results={others} />
        </Section>
      )}
    </>
  );
}

const STATUS_ICON: Record<MatchStatus, { icon: LucideIcon; color: string }> = {
  direct: { icon: CircleCheck, color: "text-success" },
  transferable: { icon: CircleAlert, color: "text-info" },
  partial: { icon: CircleDashed, color: "text-warning" },
  absent: { icon: CircleX, color: "text-danger" },
  to_confirm: { icon: CircleHelp, color: "text-ink-muted" },
};

function ResultList({ label, results }: { label: string; results: MatchResult[] }) {
  return (
    <ul aria-label={label} className="flex max-w-4xl flex-col">
      {results.map((r, i) => {
        const { icon: Icon, color } = STATUS_ICON[r.status];
        return (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1 border-t border-rule py-3 first:border-t-0 first:pt-0 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <div className="min-w-0">
              <h3 className="font-semibold break-words text-ink">{r.requirement.label}</h3>
              <p className="text-ink">{r.reason}</p>
              {r.proofs.length > 0 && (
                <ul aria-label={`Preuves pour ${r.requirement.label}`} className="mt-1 flex flex-col gap-0.5 text-sm text-ink-muted">
                  {r.proofs.map((p) => (
                    <li key={p.entityId} className="break-words">
                      <a href={hrefOf(RUBRIC_ROUTE[p.rubric])} className={LINK}>
                        {p.label}
                      </a>{" "}
                      ({p.detail}){p.excerpt && ` : « ${shorten(p.excerpt)} »`}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="text-sm">
              <p className="flex items-start gap-1.5 font-semibold text-ink">
                <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${color}`} />
                {MATCH_LABEL[r.status]}
              </p>
              <p className="pl-5.5 text-ink-muted">
                {CATEGORY_LABEL[r.requirement.category]}
                {r.requirement.importance &&
                  ` · ${r.requirement.importance === "to_confirm" ? "importance à confirmer" : IMPORTANCE_LABEL[r.requirement.importance].toLowerCase()}`}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const shorten = (s: string) => ([...s].length > 160 ? `${[...s].slice(0, 159).join("")}…` : s);

function Elements({ report }: { report: MatchReport }) {
  const item = (e: ProfileElement) => (
    <li key={e.entityId} className="border-t border-rule py-2 break-words first:border-t-0 first:pt-0">
      <a href={hrefOf(RUBRIC_ROUTE[e.rubric])} className={LINK}>
        {e.label}
      </a>{" "}
      <span className="text-sm text-ink-muted">({e.detail})</span>
      {e.requirements.length > 0 && <p className="text-sm text-ink">Répond à : {e.requirements.join(", ")}</p>}
    </li>
  );
  return (
    <>
      {report.highlights.length > 0 && (
        <Section id="offre-valoriser" title="À valoriser dans votre candidature" description="Entrées de votre profil qui répondent, au moins en partie, à des exigences. Les plus utiles d'abord.">
          <ul aria-label="À valoriser" className="flex max-w-4xl flex-col">
            {report.highlights.map(item)}
          </ul>
        </Section>
      )}
      {report.secondary.length > 0 && (
        <Section id="offre-secondaires" title="Secondaires pour cette offre">
          <details>
            <summary className={`w-fit cursor-pointer ${LINK}`}>
              {report.secondary.length > 1 ? `Voir les ${report.secondary.length} entrées` : "Voir l'entrée"} sans lien reconnu avec une exigence
            </summary>
            <ul aria-label="Secondaires" className="mt-3 flex max-w-4xl flex-col">
              {report.secondary.map(item)}
            </ul>
          </details>
        </Section>
      )}
    </>
  );
}

function Advice({ report }: { report: MatchReport }) {
  const advice = new Map(report.results.flatMap((r) => (r.advice ? [[r.advice.text, r.advice.route] as const] : [])));
  const absent = report.results.some((r) => r.status === "absent");
  if (advice.size === 0 && !absent) return null;
  const rubricOf = (route: string) => Object.entries(RUBRIC_ROUTE).find(([, v]) => v === route)?.[0] as keyof typeof RUBRIC_LABEL;
  return (
    <Section id="offre-conseils" title="Pour améliorer ce résultat">
      <ul className="flex max-w-[75ch] list-disc flex-col gap-1.5 pl-5 text-ink">
        {[...advice].map(([text, route]) => (
          <li key={text}>
            {text}{" "}
            <a href={hrefOf(route)} className={LINK}>
              Ouvrir {RUBRIC_LABEL[rubricOf(route)]}
            </a>
          </li>
        ))}
        {absent && (
          <li>
            Si vous avez déjà pratiqué une compétence marquée absente, ajoutez-la à votre profil avec l'expérience ou le projet qui le montre. Sinon, laissez-la absente : une
            compétence inventée se voit en entretien.
          </li>
        )}
      </ul>
    </Section>
  );
}
