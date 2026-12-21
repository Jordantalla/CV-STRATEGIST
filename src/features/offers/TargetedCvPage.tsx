import { Check, FilePlus2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cvHref, goTo, hrefOf, matchHref, offerHref } from "../../app/routing";
import { useLeaveGuard } from "../../app/useRoute";
import { sameDraft, toDraft } from "../../core/cv/draft";
import type { CvDraft } from "../../core/cv/resolve";
import { applyProposals, cleanOfferTitle, fullDraft, outline, planTargetedCv, type Outline, type Proposal, type ProposalGroup } from "../../core/cv/targeted";
import { DEFAULT_TEMPLATE } from "../../core/cv/templates";
import { matchOffer } from "../../core/offers/match";
import type { ProfileData } from "../../core/profile/gaps";
import { userMessage } from "../../lib/errors";
import { CommandError, cvs, jobOffers, NativeUnavailableError, type CvDocument, type CvTemplate, type OfferReview } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { RadioGroup, SelectField, TextField } from "../../ui/Field";
import { EmptyState, PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { CV_TITLE_MAX } from "../cv/CvListPage";
import { TemplatePicker } from "../cv/TemplatePicker";
import { loadProfileData } from "../profile/profileData";
import { thisMonth } from "./labels";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; review: OfferReview; data: ProfileData; existing: { id: string; title: string }[] }
  | { kind: "not-found" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

async function load(id: string): Promise<Load> {
  try {
    const [review, data, existing] = await Promise.all([jobOffers.review(id), loadProfileData(), cvs.list()]);
    return { kind: "ready", review, data, existing };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    if (error instanceof CommandError && error.payload.kind === "not_found") return { kind: "not-found" };
    return { kind: "error", message: userMessage(error) };
  }
}

const LINK = "text-accent underline underline-offset-2";
const TITLE = "Préparer un CV pour cette offre";

/** CV ciblé (L20) : propositions justifiées, acceptées ou refusées une par une, puis création. */
export function TargetedCvPage({ id }: { id: string }) {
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
    <a href={matchHref(id)} className={LINK}>
      Correspondance avec mon profil
    </a>
  );
  switch (state.kind) {
    case "loading":
      return (
        <>
          <PageHeader title={TITLE} actions={back} />
          <p className="mt-6 text-ink-muted">Préparation des propositions…</p>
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
      return (
        <PageHeader
          title="Offre introuvable"
          description="Cette offre n'existe plus : elle a peut-être été supprimée."
          actions={
            <a href={hrefOf("offres")} className={LINK}>
              Toutes mes offres
            </a>
          }
        />
      );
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
      return state.review.requirements.some((r) => r.category !== "mission") ? (
        <Prepare id={id} review={state.review} data={state.data} existing={state.existing} back={back} />
      ) : (
        <>
          <PageHeader title={TITLE} actions={back} />
          <div className="mt-6">
            <EmptyState
              title="Les propositions partent des exigences vérifiées, et cette offre n'en a pas."
              action={
                <a href={offerHref(id)} className={LINK}>
                  Vérifier les exigences
                </a>
              }
            >
              Vérifiez d'abord ce que l'offre demande.
            </EmptyState>
          </div>
        </>
      );
  }
}

type Decision = "yes" | "no";

const GROUPS: { group: ProposalGroup; id: string; title: string; description: string }[] = [
  { group: "headline", id: "cible-intitule", title: "Intitulé sous votre nom", description: "Vous pourrez encore le modifier dans l'éditeur, sans changer votre profil." },
  { group: "add", id: "cible-ajouts", title: "Ajouter depuis votre profil", description: "Seulement des entrées dont votre profil donne la preuve." },
  { group: "order", id: "cible-ordre", title: "Mettre en avant", description: "L'ordre change, pas le contenu." },
  { group: "remove", id: "cible-retraits", title: "Alléger", description: "Vos emplois, stages et formations ne sont jamais proposés au retrait : un trou dans le parcours tromperait le recruteur." },
];

const OPTIONS = [
  { value: "yes", label: "Accepter" },
  { value: "no", label: "Refuser" },
] as const;

function Prepare({ id, review, data, existing, back }: { id: string; review: OfferReview; data: ProfileData; existing: { id: string; title: string }[]; back: ReactNode }) {
  const { offer, requirements } = review;
  const [title, setTitle] = useState(() => `CV ${[cleanOfferTitle(offer.title) || offer.title, offer.company].filter(Boolean).join(" — ")}`.slice(0, CV_TITLE_MAX));
  const [startId, setStartId] = useState("");
  const [startCv, setStartCv] = useState<CvDocument | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [template, setTemplate] = useState<CvTemplate>(DEFAULT_TEMPLATE);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [creating, setCreating] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useLeaveGuard(Object.keys(decisions).length > 0 && createdId === null);
  // Après la levée de la protection ci-dessus : les effets s'exécutent dans l'ordre.
  useEffect(() => {
    if (createdId) goTo(cvHref(createdId));
  }, [createdId]);

  const loadingStart = startId !== "" && startCv?.id !== startId;
  const report = useMemo(() => matchOffer(data, requirements, offer.title, thisMonth()), [data, requirements, offer.title]);
  const base = useMemo(
    (): CvDraft => (startCv ? { ...toDraft(startCv), targetId: offer.targetId ?? startCv.targetId } : fullDraft(data, template, "", offer.targetId)),
    [startCv, data, template, offer.targetId],
  );
  const plan = useMemo(() => planTargetedCv(base, data, report, offer), [base, data, report, offer]);
  const proposed = useMemo(() => applyProposals(base, plan.proposals, () => true), [base, plan]);
  const kept = useMemo(() => applyProposals(base, plan.proposals, (p) => decisions[p] === "yes"), [base, plan, decisions]);

  const count = (d: Decision) => plan.proposals.filter((p) => decisions[p.id] === d).length;
  const pending = plan.proposals.length - count("yes") - count("no");
  const titleError = title.trim() === "" ? "Donnez un titre à ce CV." : null;

  const latestStart = useRef("");
  async function onStart(value: string) {
    latestStart.current = value;
    setStartId(value);
    setDecisions({});
    setStartError(null);
    setStartCv(null);
    if (value === "") return;
    try {
      const cv = await cvs.get(value);
      // Une réponse tardive ne remplace pas un choix plus récent.
      if (latestStart.current === value) setStartCv(cv);
    } catch (e) {
      if (latestStart.current !== value) return;
      setStartId("");
      setStartError(userMessage(e));
    }
  }

  async function onCreate() {
    if (creating || titleError || loadingStart) return;
    setCreating(true);
    setError(null);
    try {
      const cv = await cvs.createForOffer(id, { ...kept, title });
      setCreatedId(cv.id);
    } catch (e) {
      setError(userMessage(e));
      setCreating(false);
    }
  }

  return (
    <>
      <PageHeader
        title={`Préparer un CV : ${offer.title}`}
        description="L'application propose, vous décidez. Rien n'est ajouté sans preuve dans votre profil, et aucun texte n'est rédigé à votre place."
        actions={back}
      />
      <div className="mt-6">
        <PageBody>
          {offer.reviewStale && (
            <Notice tone="warning" variant="block">
              Le texte de l'offre a changé depuis la vérification des exigences : ces propositions portent sur l'ancien texte.{" "}
              <a href={offerHref(id)} className="underline">
                Vérifier à nouveau
              </a>
            </Notice>
          )}

          <Section id="cible-depart" title="Point de départ" description="Un nouveau CV sera créé. Le CV choisi ici n'est pas modifié.">
            <div className="flex max-w-3xl flex-col gap-4">
              <SelectField label="Partir de" value={startId} onChange={(e) => void onStart(e.currentTarget.value)} className="max-w-md" hint="Changer de point de départ efface vos réponses.">
                <option value="">Tout le profil</option>
                {existing.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </SelectField>
              {startError && (
                <Notice tone="danger" role="alert">
                  {startError}
                </Notice>
              )}
              {startId === "" && <TemplatePicker name="modele-cible" value={template} onChange={setTemplate} hint="Il ne change que la présentation, et peut être changé ensuite." />}
            </div>
          </Section>

          {loadingStart ? (
            <p className="text-ink-muted">Lecture du CV de départ…</p>
          ) : (
            <>
              <Gaps absent={plan.absent} unproven={plan.unproven} />
              {plan.proposals.length === 0 && (
                <Notice tone="info">Aucun changement à proposer : ce point de départ montre déjà ce que votre profil prouve pour cette offre. Vous pouvez créer le CV tel quel.</Notice>
              )}
              {GROUPS.map((g) => {
                const list = plan.proposals.filter((p) => p.group === g.group);
                return list.length === 0 ? null : (
                  <Section key={g.id} id={g.id} title={`${g.title}${list.length > 1 ? ` (${list.length})` : ""}`} description={g.description}>
                    <Proposals title={g.title} list={list} decisions={decisions} onDecide={(ids, d) => setDecisions((all) => ({ ...all, ...Object.fromEntries(ids.map((x) => [x, d])) }))} />
                  </Section>
                );
              })}
              <Comparison data={data} base={base} proposed={proposed} kept={kept} />
            </>
          )}

          <Section id="cible-creer" title="Créer le CV" description="Il s'ouvrira dans l'éditeur, avec l'aperçu. Tout y reste modifiable.">
            <div className="flex max-w-3xl flex-col items-start gap-4">
              <TextField
                label="Titre du CV"
                hint="Pour vous y retrouver ; il n'apparaît pas sur le CV."
                value={title}
                onChange={(e) => setTitle(e.currentTarget.value)}
                maxLength={CV_TITLE_MAX}
                required
                error={titleError}
                className="w-full max-w-md"
              />
              <p role="status" className="text-ink">
                {summary(count("yes"), count("no"), pending)}
              </p>
              {error && (
                <Notice tone="danger" role="alert">
                  {error}
                </Notice>
              )}
              <Button
                variant="primary"
                icon={<FilePlus2 aria-hidden="true" className="size-4" />}
                loading={creating}
                loadingLabel="Création…"
                disabled={titleError !== null || loadingStart}
                onClick={() => void onCreate()}
              >
                Créer ce CV
              </Button>
            </div>
          </Section>
        </PageBody>
      </div>
    </>
  );
}

function summary(yes: number, no: number, pending: number): string {
  if (yes + no + pending === 0) return "Aucune proposition à examiner.";
  const s = (n: number) => (n > 1 ? "s" : "");
  return `${yes} acceptée${s(yes)}, ${no} refusée${s(no)}, ${pending} sans réponse.${pending > 0 ? " Une proposition sans réponse n'est pas appliquée." : ""}`;
}

/** Ce que le CV ne montrera pas : dit avant les propositions, jamais comblé. */
function Gaps({ absent, unproven }: { absent: string[]; unproven: string[] }) {
  if (absent.length + unproven.length === 0) return null;
  return (
    <Section id="cible-manques" title="Ce que ce CV ne montrera pas">
      <div className="flex max-w-[75ch] flex-col gap-2 break-words text-ink">
        {absent.length > 0 && (
          <p>
            <strong>Demandé par l'offre, absent de votre profil :</strong> {absent.join(", ")}. Aucune proposition n'essaie de le masquer.
          </p>
        )}
        {unproven.length > 0 && (
          <p>
            <strong>Déclaré sans justificatif, donc non proposé :</strong> {unproven.join(", ")}.{" "}
            <a href={hrefOf("profil/competences")} className={LINK}>
              Rattacher un justificatif
            </a>
          </p>
        )}
      </div>
    </Section>
  );
}

function Proposals({ title, list, decisions, onDecide }: { title: string; list: Proposal[]; decisions: Record<string, Decision>; onDecide: (ids: string[], d: Decision) => void }) {
  return (
    <div className="flex max-w-4xl flex-col gap-3">
      {list.length > 1 && (
        <Button
          size="sm"
          className="self-start"
          icon={<Check aria-hidden="true" className="size-4" />}
          aria-label={`Tout accepter : ${title}`}
          onClick={() => onDecide(list.map((p) => p.id), "yes")}
        >
          Tout accepter
        </Button>
      )}
      <ul aria-label={title} className="flex flex-col">
        {list.map((p) => (
          <li key={p.id} className="min-w-0 border-t border-rule py-3 break-words first:border-t-0 first:pt-0">
            <RadioGroup
              legend={p.label}
              name={`proposition-${p.id}`}
              hint={
                <>
                  {p.reason}
                  {p.caution && <strong className="mt-1 block font-semibold text-ink">Attention : {p.caution}</strong>}
                </>
              }
              options={OPTIONS}
              value={decisions[p.id] ?? ""}
              onChange={(d) => onDecide([p.id], d)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Initial, proposé et retenu, côte à côte ; les écarts sont écrits, pas seulement colorés. */
function Comparison({ data, base, proposed, kept }: { data: ProfileData; base: CvDraft; proposed: CvDraft; kept: CvDraft }) {
  const from = outline(base, data);
  const columns = [
    { title: "Point de départ", draft: base },
    { title: "Proposé", draft: proposed },
    { title: "Retenu", draft: kept },
  ];
  return (
    <Section id="cible-comparer" title="Comparer" description="Le point de départ, le CV si vous acceptiez tout, et le CV selon vos réponses.">
      <div className="grid gap-6 lg:grid-cols-3">
        {columns.map((c, i) => (
          <div key={c.title} className="min-w-0 border-t-2 border-rule pt-3">
            <h3 className="font-semibold text-ink">{c.title}</h3>
            {i > 0 && sameDraft(c.draft, base) && <p className="text-sm text-ink-muted">Identique au point de départ.</p>}
            <OutlineView view={outline(c.draft, data)} from={i > 0 ? from : null} />
          </div>
        ))}
      </div>
    </Section>
  );
}

function OutlineView({ view, from }: { view: Outline; from: Outline | null }) {
  const before = new Map(from?.sections.flatMap((s) => s.entries.map((e) => [e.key, e.label] as const)));
  const now = new Set(view.sections.flatMap((s) => s.entries.map((e) => e.key)));
  const gone = [...before].filter(([k]) => !now.has(k)).map(([, label]) => label);
  return (
    <div className="mt-2 flex flex-col gap-3 text-sm break-words text-ink">
      <p>
        <span className="text-ink-muted">Intitulé :</span> {view.headline ?? "aucun"}
        {from && view.headline !== from.headline && <strong> (modifié)</strong>}
      </p>
      <ol className="flex list-decimal flex-col gap-2 pl-5">
        {view.sections.map((s) => (
          <li key={s.kind}>
            <span className="font-semibold">{s.label}</span>
            {s.entries.length > 0 && (
              <ol className="list-[lower-alpha] pl-5">
                {s.entries.map((e) => (
                  <li key={e.key}>
                    {e.label}
                    {from && !before.has(e.key) && <strong> (ajouté)</strong>}
                    {from && before.has(e.key) && before.get(e.key) !== e.label && <strong> (modifié)</strong>}
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
      {gone.length > 0 && (
        <p>
          <strong>Retiré :</strong> {gone.join(", ")}
        </p>
      )}
    </div>
  );
}
