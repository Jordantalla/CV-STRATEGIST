import { Check, Circle, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { hrefOf, cvHref, matchHref, offerHref, targetedHref } from "../../app/routing";
import { EMPTY, journeyOf, readSaved, STEP_COUNT, STEPS, toggleMark, type Journey, type JourneySaved, type StepInfo, type StepNumber } from "../../core/journey/journey";
import { userMessage } from "../../lib/errors";
import { cvs, jobOffers, type CvListItem, type JobOffer } from "../../lib/ipc";
import { CheckboxField, SelectField } from "../../ui/Field";
import { PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";

/** Seul ce pointeur est gardé dans le navigateur intégré : le travail, lui, est dans la base. */
export const STORAGE_KEY = "cv-strategist.parcours";

/** Oublie l'offre suivie et les coches (suppression de toutes les données). */
export function forgetJourney() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error("Parcours : état non effacé", error);
  }
}
const LINK = "text-accent underline underline-offset-2";

function load(): JourneySaved {
  try {
    return readSaved(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return EMPTY;
  }
}
function store(saved: JourneySaved) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch (error) {
    console.error("Parcours : état non gardé", error);
  }
}

type Data = { kind: "loading" } | { kind: "ready"; offers: JobOffer[]; cvList: CvListItem[] } | { kind: "error"; message: string };

const STATE_WORD = { done: "faite", todo: "à faire", locked: "pas encore disponible" } as const;

/** Où mène chaque étape : toujours un écran existant (§10.3, D-039). */
function stepLink(n: StepNumber, j: Journey): { href: string; label: string } | null {
  const o = j.offer;
  if (n === 1) return { href: hrefOf("offres"), label: "Ajouter une offre dans Offres" };
  if (!o) return null;
  if (n === 2 || n === 3 || n === 4) return { href: offerHref(o.id), label: n === 4 ? "Vérifier les exigences" : "Ouvrir l'offre" };
  if (n === 5) return { href: matchHref(o.id), label: "Voir la correspondance" };
  if (n === 6) return j.cv ? { href: cvHref(j.cv.id), label: `Ouvrir « ${j.cv.title} »` } : { href: targetedHref(o.id), label: "Préparer le CV" };
  return j.cv ? { href: cvHref(j.cv.id), label: n === 7 ? "Ouvrir la mise en page du CV" : n === 8 ? "Ouvrir le contrôle ATS du CV" : "Ouvrir l'aperçu et l'export" } : null;
}

function lockedText(n: StepNumber): string {
  return n <= 6 ? "Disponible une fois l'offre choisie (étape 1)." : "Disponible une fois le CV préparé (étape 6).";
}

function StepRow({ step, j, onMark }: { step: StepInfo; j: Journey; onMark: (n: StepNumber, done: boolean) => void }) {
  const state = j.states[step.n];
  const link = state === "locked" ? null : stepLink(step.n, j);
  const icon =
    state === "done" ? <Check aria-hidden="true" className="size-5 text-success" /> : state === "locked" ? <Lock aria-hidden="true" className="size-5 text-ink-muted" /> : <Circle aria-hidden="true" className="size-5 text-accent" />;
  const current = j.current === step.n;
  return (
    <li aria-current={current ? "step" : undefined} className={`flex gap-3 border-t border-rule py-3 first:border-t-0 ${current ? "bg-accent-subtle -mx-3 px-3" : ""}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="font-semibold text-ink">
          {step.n}. {step.title}
          <span className="font-normal text-ink-muted">
            {" "}
            — {STATE_WORD[state]}
            {current && ", étape en cours"}
          </span>
        </h3>
        <p className="text-sm text-ink-muted">{state === "locked" ? lockedText(step.n) : step.text}</p>
        {step.n === 6 && j.cv && <p className="text-sm break-words">CV suivi : {j.cv.title}</p>}
        {(link || (!step.derived && state !== "locked")) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {link && (
              <a href={link.href} className={LINK}>
                {link.label}
              </a>
            )}
            {!step.derived && state !== "locked" && (
              <CheckboxField label={`J'ai terminé l'étape ${step.n}`} checked={state === "done"} onChange={(e) => onMark(step.n, e.currentTarget.checked)} />
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * Parcours guidé (§10.3, L23) : les neuf étapes d'une candidature, de l'offre
 * à l'export. Chaque étape ouvre l'écran habituel ; on peut quitter et revenir
 * à tout moment, car ces écrans enregistrent au fil de la saisie.
 */
export function JourneyPage() {
  const [saved, setSaved] = useState<JourneySaved>(load);
  const [data, setData] = useState<Data>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    Promise.all([jobOffers.list(), cvs.list()])
      .then(([offers, cvList]) => {
        if (!cancelled) setData({ kind: "ready", offers, cvList });
      })
      .catch((error: unknown) => {
        if (!cancelled) setData({ kind: "error", message: userMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function update(next: JourneySaved) {
    setSaved(next);
    store(next);
  }

  const j = data.kind === "ready" ? journeyOf(saved, data.offers, data.cvList) : null;
  const lost = data.kind === "ready" && saved.offerId !== null && j?.offer === null;

  return (
    <>
      <PageHeader
        title="Parcours guidé"
        description="Les neuf étapes d'une candidature, de l'offre au CV exporté. Chaque étape ouvre l'écran habituel. Vous pouvez quitter et revenir quand vous voulez : tout est enregistré au fil de la saisie."
      />
      <PageBody>
        {data.kind === "loading" && <p className="text-ink-muted">Chargement…</p>}
        {data.kind === "error" && (
          <Notice tone="danger" variant="block">
            {data.message}
          </Notice>
        )}
        {data.kind === "ready" && j && (
          <>
            <Section id="parcours-offre" title="Offre suivie">
              <div className="flex flex-col gap-3">
                {lost && <Notice tone="warning">L'offre suivie jusqu'ici a été supprimée. Choisissez-en une autre.</Notice>}
                {data.offers.length > 0 ? (
                  <SelectField
                    label="Offre"
                    value={j.offer?.id ?? ""}
                    onChange={(e) => update({ ...saved, offerId: e.currentTarget.value || null })}
                    className="max-w-xl"
                  >
                    <option value="">Choisir une offre…</option>
                    {data.offers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.company ? `${o.title} — ${o.company}` : o.title}
                      </option>
                    ))}
                  </SelectField>
                ) : (
                  <p className="text-ink-muted">
                    Aucune offre pour l'instant.{" "}
                    <a href={hrefOf("offres")} className={LINK}>
                      Ajoutez-en une dans Offres
                    </a>
                    , puis revenez ici.
                  </p>
                )}
              </div>
            </Section>

            <Section id="parcours-etapes" title="Étapes">
              <div className="flex flex-col gap-3">
                <p role="status" className="font-semibold">
                  {j.current === null
                    ? `Les ${STEP_COUNT} étapes sont faites pour cette offre.`
                    : `Étape en cours : ${j.current} sur ${STEP_COUNT} · ${j.doneCount} faite${j.doneCount > 1 ? "s" : ""}.`}
                </p>
                {/* Barre décorative : le texte ci-dessus dit déjà la même chose. */}
                <div aria-hidden="true" className="h-2 w-full max-w-xl overflow-hidden rounded-full bg-rule">
                  <div className="h-full bg-accent" style={{ width: `${(100 * j.doneCount) / STEP_COUNT}%` }} />
                </div>
                <ol aria-label="Étapes du parcours" className="flex flex-col">
                  {STEPS.map((s) => (
                    <StepRow key={s.n} step={s} j={j} onMark={(n, done) => update(toggleMark(saved, n, done))} />
                  ))}
                </ol>
              </div>
            </Section>
          </>
        )}
      </PageBody>
    </>
  );
}
