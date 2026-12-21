import { FileUp } from "lucide-react";
import { useEffect, useState } from "react";
import { matchHref, offerHref } from "../../app/routing";
import { assessText } from "../../core/import/assess";
import { textFromParagraphs, wordCount } from "../../core/offers/offer";
import { userMessage } from "../../lib/errors";
import { jobOffers, jobTargets, type JobOffer, type JobTarget } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";
import { readDocument } from "../import/readDocument";
import { EntriesPage } from "../profile/entries";
import { CONTRACT_LABEL, LEVEL_LABEL } from "../targets/labels";
import { OfferEditor, type Prefill } from "./OfferEditor";

const SOURCE_LABEL: Record<JobOffer["source"], string> = {
  text: "Texte collé ou saisi",
  pdf: "Fichier PDF",
  docx: "Fichier Word",
  txt: "Fichier texte",
};

type ImportState = { kind: "idle" } | { kind: "running" } | { kind: "cancelled" } | { kind: "error"; message: string };

const NO_TEXT =
  "Aucun texte n'a été trouvé : ce document est probablement scanné ou composé d'images. Copiez le texte de l'offre depuis le site, puis collez-le ici.";

const API = { list: jobOffers.list, remove: jobOffers.remove };

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function reviewStatus(o: JobOffer): string {
  if (o.reviewedAt === null) return "Exigences à vérifier.";
  if (o.reviewStale) return "Le texte a changé depuis la vérification des exigences.";
  if (o.requirementCount === 0) return "Aucune exigence retenue.";
  const many = o.requirementCount > 1 ? "s" : "";
  const total = `${o.requirementCount} exigence${many} vérifiée${many}`;
  return o.mandatoryCount > 0 ? `${total}, dont ${o.mandatoryCount} obligatoire${o.mandatoryCount > 1 ? "s" : ""}.` : `${total}.`;
}

/** Page « Offres » (§4.4) : ajout par collage, saisie ou fichier, lecture, modification, suppression. */
export function OffersPage() {
  const [targets, setTargets] = useState<JobTarget[]>([]);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [reading, setReading] = useState<ImportState>({ kind: "idle" });

  useEffect(() => {
    let cancelled = false;
    // Sans la liste des objectifs, la page reste utilisable : le rattachement est facultatif.
    jobTargets.list().then(
      (items) => {
        if (!cancelled) setTargets(items);
      },
      (error: unknown) => console.error("Lecture des objectifs échouée", error),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function importFile(open: () => void) {
    if (reading.kind === "running") return;
    setReading({ kind: "running" });
    try {
      const picked = await jobOffers.pick();
      if (picked.kind === "cancelled") {
        setReading({ kind: "cancelled" });
        return;
      }
      const file = await readDocument(picked);
      if (!file.ok) {
        setReading({ kind: "error", message: file.message });
        return;
      }
      const isPdf = picked.kind === "pdf";
      const warnings = assessText(file.paragraphs.map((p) => p.text), file.pages ?? 1);
      const text = textFromParagraphs(file.paragraphs);
      if (text === "" || (isPdf && warnings.includes("no_text"))) {
        setReading({ kind: "error", message: NO_TEXT });
        return;
      }
      setPrefill({ fileName: picked.fileName, source: picked.kind, text, partial: isPdf && warnings.length > 0 });
      setReading({ kind: "idle" });
      open();
    } catch (error) {
      setReading({ kind: "error", message: userMessage(error) });
    }
  }

  /** Fin de la saisie : le formulaire suivant repart vide. */
  const reset = () => {
    setPrefill(null);
    setReading({ kind: "idle" });
  };

  return (
    <EntriesPage
      title="Offres"
      description="Les offres d'emploi auxquelles vous voulez répondre. Elles restent sur cet ordinateur."
      api={API}
      entity="l'offre"
      nameOf={(o) => o.title}
      text={{
        add: "Coller ou saisir une offre",
        saved: "Offre enregistrée.",
        deleted: "Offre supprimée.",
        loading: "Chargement des offres…",
        emptyTitle: "Aucune offre enregistrée.",
        emptyText: "Copiez le texte d'une annonce depuis un site d'emploi, ou importez le fichier reçu.",
        listLabel: "Offres enregistrées",
        deleteTitle: "Supprimer cette offre ?",
      }}
      deleteText={(o) => `« ${o.title} » et son texte seront supprimés. Vos CV et votre profil ne changent pas.`}
      busy={reading.kind === "running"}
      moreActions={(open) => (
        <Button
          variant="secondary"
          icon={<FileUp aria-hidden="true" className="size-4" />}
          loading={reading.kind === "running"}
          loadingLabel="Lecture du fichier…"
          onClick={() => void importFile(open)}
        >
          Importer un fichier…
        </Button>
      )}
      intro={
        <div aria-live="polite" className="empty:hidden">
          {reading.kind === "cancelled" && <p className="text-ink-muted">Import annulé.</p>}
          {reading.kind === "error" && (
            <Notice tone="danger" variant="block">
              {reading.message}
            </Notice>
          )}
        </div>
      }
      renderMeta={(o) => {
        const details = [
          o.company,
          o.location,
          o.contractType && CONTRACT_LABEL[o.contractType],
          o.experienceLevel && LEVEL_LABEL[o.experienceLevel],
        ].filter(Boolean);
        const target = targets.find((t) => t.id === o.targetId);
        return (
          <>
            {details.length > 0 && <p>{details.join(" · ")}</p>}
            {target && <p>Objectif : {target.title}</p>}
            <p className="text-sm">
              {SOURCE_LABEL[o.source]}, ajouté le {day(o.createdAt)}
            </p>
          </>
        );
      }}
      renderBody={(o) => (
        <>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <a href={offerHref(o.id)} className="text-accent underline underline-offset-2">
              {o.reviewedAt !== null && !o.reviewStale ? "Voir les exigences" : "Vérifier les exigences"}
              <span className="sr-only"> de l'offre {o.title}</span>
            </a>
            {o.reviewedAt !== null && o.requirementCount > 0 && (
              <a href={matchHref(o.id)} className="text-accent underline underline-offset-2">
                Comparer à mon profil<span className="sr-only"> l'offre {o.title}</span>
              </a>
            )}
            <span className="text-sm text-ink-muted">{reviewStatus(o)}</span>
          </p>
          <details className="mt-1">
            <summary className="w-fit cursor-pointer text-accent underline underline-offset-2">
              Lire le texte ({wordCount(o.text)} mots)<span className="sr-only"> de l'offre {o.title}</span>
            </summary>
            {/* Texte venu de l'extérieur : affiché comme du texte, jamais interprété. */}
            <p className="mt-2 border-l-2 border-rule pl-4 break-words whitespace-pre-wrap text-ink">{o.text}</p>
          </details>
        </>
      )}
      renderEditor={(initial, callbacks) => (
        <OfferEditor
          key={initial?.id ?? "new"}
          initial={initial}
          prefill={initial ? null : prefill}
          targets={targets}
          onDirtyChange={callbacks.onDirtyChange}
          onCancel={() => {
            reset();
            callbacks.onCancel();
          }}
          onSaved={(o) => {
            reset();
            callbacks.onSaved(o);
          }}
        />
      )}
    />
  );
}
