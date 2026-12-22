import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { applicationsHref, cvHref, hrefOf, matchHref, offerHref, type RouteId } from "../../app/routing";
import { dueFollowUps, today } from "../../core/applications/applications";
import { auditCv } from "../../core/ats/structure";
import { buildDashboard, type Alert, type CvAudit, type DashboardInput, type ReviewedOffer, type Term } from "../../core/dashboard/dashboard";
import { toDraft } from "../../core/cv/draft";
import { resolveCv } from "../../core/cv/resolve";
import { thisMonth } from "../../core/import/dates";
import { matchOffer } from "../../core/offers/match";
import { profileGaps } from "../../core/profile/gaps";
import { userMessage } from "../../lib/errors";
import { applications, cvRender, cvs, jobOffers, missingNotes, NativeUnavailableError, type Application } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { FollowUp } from "../applications/FollowUp";
import { loadProfileData } from "../profile/profileData";

const LINK = "text-accent underline underline-offset-2";
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

type Ready = { input: DashboardInput; apps: Application[]; skipped: number };
type Load = { kind: "loading" } | { kind: "unavailable" } | { kind: "error"; message: string } | { kind: "ready"; data: Ready };

/**
 * Tout est relu à chaque ouverture : rien n'est mis en cache, les chiffres sont ceux des données.
 * Un CV ou une offre illisible n'empêche pas d'afficher le reste ; il est compté à part.
 */
async function fetchDashboard(): Promise<Ready> {
  const [cvList, apps, offers, profile, notes] = await Promise.all([cvs.list(), applications.list(), jobOffers.list(), loadProfileData(), missingNotes.list()]);
  const now = thisMonth();
  const audits = await Promise.allSettled(
    cvList.map(async (item): Promise<CvAudit> => {
      const draft = toDraft(await cvs.get(item.id));
      const render = resolveCv(draft, profile);
      // La compilation peut échouer (fichier de rendu absent…) : le contrôle de structure reste utile sans elle.
      const checked = await cvRender.layoutCheck(render).catch((error: unknown) => {
        console.error("Mise en page d'un CV non contrôlée", error);
        return null;
      });
      return {
        cv: { id: item.id, title: item.title },
        audit: auditCv({ draft, render, now, pageCount: checked?.pageCount ?? null }),
        layout: checked && { pages: checked.pageCount, maxPages: render.layout.maxPages, issues: checked.issues.length },
      };
    }),
  );
  const reviewed = await Promise.allSettled(
    offers
      .filter((o) => o.reviewedAt !== null && !o.reviewStale)
      .map(async (o): Promise<ReviewedOffer> => {
        const { offer, requirements } = await jobOffers.review(o.id);
        return { offer, requirements, match: matchOffer(profile, requirements, offer.title, now) };
      }),
  );
  const ok = <T,>(r: PromiseSettledResult<T>[]) => r.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
  const failed = [...audits, ...reviewed].filter((x) => x.status === "rejected");
  for (const f of failed) console.error("Élément du tableau de bord illisible", (f as PromiseRejectedResult).reason);
  return {
    input: { cvs: cvList, audits: ok(audits), applications: apps, offers, reviewed: ok(reviewed), profileGaps: profileGaps(profile).length + notes.length, day: today() },
    apps,
    skipped: failed.length,
  };
}

/** Chiffre clé : le lien mène à la liste qui l'explique ; la définition est écrite dessous. */
function Figure({ value, label, href, children }: { value: number; label: string; href: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-1 border-l-2 border-rule pl-4">
      <a href={href} className="group w-fit">
        <span className="block font-serif text-3xl font-semibold text-ink tabular-nums">{value}</span>
        <span className={`${LINK} group-hover:no-underline`}>{label}</span>
      </a>
      <span className="text-sm text-ink-muted">{children}</span>
    </li>
  );
}

/** Bloc vide : ce qu'il faut faire pour le remplir, avec le lien. */
function Empty({ children, to, label }: { children: ReactNode; to: RouteId; label: string }) {
  return (
    <p className="text-ink-muted">
      {children}{" "}
      <a href={hrefOf(to)} className={LINK}>
        {label}
      </a>
    </p>
  );
}

function AlertItem({ alert }: { alert: Alert }) {
  switch (alert.kind) {
    case "profile":
      return (
        <>
          Profil : {plural(alert.count, "information à compléter", "informations à compléter")}.{" "}
          <a href={hrefOf("profil/a-completer")} className={LINK}>
            Voir ce qui manque
          </a>
        </>
      );
    case "offer_to_review":
      return (
        <>
          Offre « {alert.offer.title} » : {alert.stale ? "texte modifié depuis la vérification des exigences" : "exigences pas encore vérifiées"}.{" "}
          <a href={offerHref(alert.offer.id)} className={LINK}>
            Vérifier les exigences<span className="sr-only"> de {alert.offer.title}</span>
          </a>
        </>
      );
    case "cv":
      return (
        <>
          CV « {alert.cv.title} » :{" "}
          {[
            alert.blocking + alert.warnings > 0 &&
              `${[alert.blocking && plural(alert.blocking, "problème bloquant", "problèmes bloquants"), alert.warnings && plural(alert.warnings, "avertissement", "avertissements")].filter(Boolean).join(" et ")} dans le contrôle de structure`,
            alert.layout > 0 && plural(alert.layout, "problème de mise en page", "problèmes de mise en page"),
          ]
            .filter(Boolean)
            .join(" ; ")}
          .{" "}
          <a href={cvHref(alert.cv.id)} className={LINK}>
            Ouvrir le CV<span className="sr-only"> {alert.cv.title}</span>
          </a>
        </>
      );
    case "sent_without_cv":
      return (
        <>
          Candidature « {alert.application.position} — {alert.application.company} » : envoyée, sans le CV envoyé noté.{" "}
          <a href={hrefOf("candidatures")} className={LINK}>
            Compléter dans Candidatures
          </a>
        </>
      );
  }
}

function Terms({ terms, detail }: { terms: readonly Term[]; detail: (t: Term) => string }) {
  return (
    <ol className="flex flex-col gap-1">
      {terms.map((t) => (
        <li key={t.label}>
          <span className="font-semibold text-ink">{t.label}</span> <span className="text-ink-muted">— {detail(t)}</span>
        </li>
      ))}
    </ol>
  );
}

const offersOf = (t: Term) => `${plural(t.offers, "offre", "offres")}${t.mandatory ? `, ${t.mandatory === t.offers ? "obligatoire partout" : `obligatoire dans ${t.mandatory}`}` : ""}`;

/** Page d'accueil (§9, L26) : où en sont le profil, les CV, les offres et les candidatures. */
export function DashboardPage() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const fetchInto = useCallback((alive: () => boolean) => {
    fetchDashboard().then(
      (data) => alive() && setLoad({ kind: "ready", data }),
      (error: unknown) =>
        alive() && setLoad(error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) }),
    );
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetchInto(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchInto]);
  const refresh = () => {
    setLoad({ kind: "loading" });
    fetchInto(() => true);
  };
  const board = useMemo(() => (load.kind === "ready" ? buildDashboard(load.data.input) : null), [load]);

  const header = (
    <PageHeader
      title="Tableau de bord"
      description="Où vous en êtes, d'après les données de cet ordinateur. Chaque chiffre mène à la page qui l'explique ; rien n'est estimé."
    />
  );
  if (load.kind !== "ready" || !board) {
    return (
      <>
        {header}
        <div aria-live="polite">
          {load.kind === "loading" && <p className="text-ink-muted">Lecture de vos données…</p>}
          {load.kind === "unavailable" && <DesktopOnly />}
          {load.kind === "error" && (
            <Notice tone="danger" variant="block">
              {load.message}{" "}
              <Button variant="tertiary" size="sm" onClick={refresh}>
                Réessayer
              </Button>
            </Notice>
          )}
        </div>
      </>
    );
  }

  const { counts } = board;
  const due = dueFollowUps(load.data.apps, load.data.input.day);
  const hasReviewed = load.data.input.reviewed.length > 0;
  return (
    <>
      {header}
      {load.data.skipped > 0 && (
        <Notice tone="warning" variant="block">
          {load.data.skipped > 1 ? `${load.data.skipped} CV ou offres n'ont pas pu être lus : ils manquent` : "Un CV ou une offre n'a pas pu être lu : il manque"} dans les alertes et les compétences ci-dessous.
        </Notice>
      )}
      <h2 className="sr-only">Chiffres clés</h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-6 gap-y-5">
        <Figure value={counts.cvs} label={counts.cvs > 1 ? "CV créés" : "CV créé"} href={hrefOf("cv")}>
          Dans Mes CV.
        </Figure>
        <Figure value={counts.applications} label={counts.applications > 1 ? "Candidatures" : "Candidature"} href={hrefOf("candidatures")}>
          Tous statuts confondus.
        </Figure>
        <Figure value={counts.active} label="En cours" href={applicationsHref("active")}>
          Envoyée, en attente, entretien ou test technique.
        </Figure>
        <Figure value={counts.interviews} label="Avec entretien" href={applicationsHref("interviews")}>
          Passées au moins une fois par « Entretien ».
        </Figure>
        <Figure value={counts.due} label={counts.due > 1 ? "Relances à faire" : "Relance à faire"} href={applicationsHref("due")}>
          Aujourd'hui ou en retard.
        </Figure>
      </ul>

      <div className="@container">
        <div className="grid gap-x-10 gap-y-8 border-t border-rule pt-6 @3xl:grid-cols-2">
          <Section className="border-t-0! pt-0!" id="alertes" title="À faire">
            {board.alerts.length === 0 && due.length === 0 ? (
              <p className="text-ink-muted">Rien à signaler d'après vos données actuelles.</p>
            ) : (
              <ul className="flex list-disc flex-col gap-2 pl-5">
                {due.map((a) => (
                  <li key={`due-${a.id}`}>
                    Relance « {a.position} — {a.company} » : <FollowUp a={a} day={load.data.input.day} />.{" "}
                    <a href={hrefOf("candidatures")} className={LINK}>
                      Voir les candidatures
                    </a>
                  </li>
                ))}
                {board.alerts.map((alert, i) => (
                  <li key={i}>
                    <AlertItem alert={alert} />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section className="border-t-0! pt-0!" id="derniers-cv" title="Derniers CV modifiés">
            {board.recentCvs.length === 0 ? (
              <Empty to="cv" label="Créer un CV">
                Aucun CV pour l'instant.
              </Empty>
            ) : (
              <ul className="flex flex-col gap-1">
                {board.recentCvs.map((cv) => (
                  <li key={cv.id}>
                    <a href={cvHref(cv.id)} className={LINK}>
                      {cv.title}
                    </a>{" "}
                    <span className="text-ink-muted">
                      — modifié le {shortDay(cv.updatedAt)}
                      {cv.layout && (
                        <>
                          {" · "}
                          {plural(cv.layout.pages, "page", "pages")}
                          {cv.layout.pages > cv.layout.maxPages && (
                            <span className="font-semibold text-ink"> (limite choisie : {cv.layout.maxPages})</span>
                          )}
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section className="border-t-0! pt-0!" id="dernieres-offres" title="Dernières offres analysées">
            {board.recentOffers.length === 0 ? (
              <Empty to="offres" label="Ajouter une offre">
                Aucune offre aux exigences vérifiées.
              </Empty>
            ) : (
              <ul className="flex flex-col gap-1">
                {board.recentOffers.map((o) => (
                  <li key={o.id}>
                    <a href={matchHref(o.id)} className={LINK}>
                      {o.title}
                      {o.company ? ` — ${o.company}` : ""}
                    </a>{" "}
                    <span className="text-ink-muted">
                      — vérifiée le {shortDay(o.reviewedAt ?? "")}
                      {o.reviewStale ? ", texte modifié depuis" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section className="border-t-0! pt-0!" id="frequentes" title="Compétences souvent demandées" description="Compétences, outils, technologies, certifications et langues demandés par au moins deux offres vérifiées.">
            {board.frequent.length > 0 ? (
              <Terms terms={board.frequent} detail={offersOf} />
            ) : (
              <Empty to="offres" label="Vérifier d'autres offres">
                {hasReviewed ? "Aucune compétence n'est encore demandée par deux offres vérifiées." : "Aucune offre aux exigences vérifiées."}
              </Empty>
            )}
          </Section>

          <Section className="border-t-0! pt-0!" id="a-developper" title="Compétences à développer" description="Exigences obligatoires ou souhaitées des offres vérifiées que votre profil ne montre pas, d'après la correspondance.">
            {board.toDevelop.length > 0 ? (
              <Terms terms={board.toDevelop} detail={(t) => `absente du profil, ${offersOf(t)}`} />
            ) : hasReviewed ? (
              <p className="text-ink-muted">Aucune exigence obligatoire ou souhaitée des offres vérifiées n'est absente de votre profil.</p>
            ) : (
              <Empty to="offres" label="Vérifier une offre">
                Aucune offre aux exigences vérifiées.
              </Empty>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
