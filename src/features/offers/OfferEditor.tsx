import { useMemo, useRef } from "react";
import { guessTitle } from "../../core/offers/analyze";
import { OFFER_LIMITS, validateOffer, type OfferValues } from "../../core/offers/offer";
import { CONTRACT_TYPES, EXPERIENCE_LEVELS, jobOffers, type JobOffer, type JobTarget } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { SelectField, TextAreaField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { EditorFooter, EditorFrame, useEntryForm, type EditorCallbacks } from "../profile/entries";
import { CONTRACT_LABEL, LEVEL_LABEL } from "../targets/labels";

/** Texte lu dans un fichier, à vérifier avant d'enregistrer l'offre. */
export interface Prefill {
  fileName: string;
  source: JobOffer["source"];
  text: string;
  /** Peu de texte trouvé : une partie du fichier est peut-être en image. */
  partial: boolean;
}

const toValues = (o: JobOffer | null, prefill: Prefill | null): OfferValues => ({
  title: o?.title ?? "",
  company: o?.company ?? "",
  location: o?.location ?? "",
  contractType: o?.contractType ?? "",
  experienceLevel: o?.experienceLevel ?? "",
  targetId: o?.targetId ?? "",
  text: o?.text ?? prefill?.text ?? "",
});

export function OfferEditor({
  initial,
  prefill,
  targets,
  ...callbacks
}: { initial: JobOffer | null; prefill: Prefill | null; targets: JobTarget[] } & EditorCallbacks<JobOffer>) {
  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial, prefill),
    // Le texte lu dans un fichier n'est pas encore enregistré : quitter demande confirmation.
    startsDirty: prefill !== null,
    validate: validateOffer,
    order: ["title", "company", "location", "text"],
    limits: OFFER_LIMITS,
    firstField: "title",
    message: (field, code) => (field === "text" && code === "required" ? "Collez ou saisissez le texte de l'offre." : undefined),
    save: (v) => {
      const input = {
        title: v.title,
        company: v.company.trim() || null,
        location: v.location.trim() || null,
        contractType: v.contractType === "" ? null : (v.contractType as (typeof CONTRACT_TYPES)[number]),
        experienceLevel: v.experienceLevel === "" ? null : (v.experienceLevel as (typeof EXPERIENCE_LEVELS)[number]),
        targetId: v.targetId || null,
        source: initial?.source ?? prefill?.source ?? ("text" as const),
        text: v.text,
      };
      return initial ? jobOffers.update(initial.id, input) : jobOffers.create(input);
    },
  });
  const v = f.values;
  // Proposé, jamais rempli d'office : l'intitulé reste le choix de l'utilisateur.
  const suggested = useMemo(() => (v.title.trim() === "" ? guessTitle(v.text) : null), [v.title, v.text]);

  return (
    <EditorFrame title={initial ? `Modifier l'offre ${initial.title}` : "Nouvelle offre"}>
      <form ref={formRef} onSubmit={(e) => void f.onSubmit(e)} noValidate className="flex flex-col gap-4">
        {prefill && (
          <Notice tone={prefill.partial ? "warning" : "info"} variant="block">
            Texte lu dans « {prefill.fileName} ». Vérifiez-le, puis indiquez l'intitulé du poste.
            {prefill.partial && " Très peu de texte a été trouvé : une partie du fichier est peut-être en image."}
          </Notice>
        )}
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField
            label="Intitulé du poste"
            name="title"
            hint="Tel qu'il est écrit dans l'offre"
            value={v.title}
            maxLength={OFFER_LIMITS.title}
            error={f.errorOf("title")}
            onChange={(e) => f.set("title", e.currentTarget.value)}
            className="sm:col-span-2"
          />
          {suggested && (
            <Button
              variant="tertiary"
              size="sm"
              className="-mt-2 w-fit max-w-full sm:col-span-2"
              onClick={() => {
                f.set("title", suggested);
                formRef.current?.querySelector<HTMLInputElement>("[name=title]")?.focus();
              }}
            >
              <span className="truncate">Utiliser « {suggested} »</span>
            </Button>
          )}
          <TextField
            label="Entreprise"
            optional
            name="company"
            value={v.company}
            maxLength={OFFER_LIMITS.company}
            error={f.errorOf("company")}
            onChange={(e) => f.set("company", e.currentTarget.value)}
          />
          <TextField
            label="Lieu"
            optional
            name="location"
            value={v.location}
            maxLength={OFFER_LIMITS.location}
            error={f.errorOf("location")}
            onChange={(e) => f.set("location", e.currentTarget.value)}
          />
          <SelectField label="Contrat" optional name="contractType" value={v.contractType} onChange={(e) => f.set("contractType", e.currentTarget.value)}>
            <option value="">Non précisé</option>
            {CONTRACT_TYPES.map((c) => (
              <option key={c} value={c}>
                {CONTRACT_LABEL[c]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Niveau demandé"
            optional
            name="experienceLevel"
            value={v.experienceLevel}
            onChange={(e) => f.set("experienceLevel", e.currentTarget.value)}
          >
            <option value="">Non précisé</option>
            {EXPERIENCE_LEVELS.map((l) => (
              <option key={l} value={l}>
                {LEVEL_LABEL[l]}
              </option>
            ))}
          </SelectField>
          {(targets.length > 0 || v.targetId !== "") && (
            <SelectField
              label="Objectif"
              optional
              name="targetId"
              hint="Pour retrouver les offres liées à un même poste visé"
              value={v.targetId}
              error={f.errorOf("targetId")}
              onChange={(e) => f.set("targetId", e.currentTarget.value)}
              className="sm:col-span-2"
            >
              <option value="">Aucun</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </SelectField>
          )}
          {/* Pas de `maxLength` : un collage trop long serait coupé sans prévenir. */}
          <TextAreaField
            label="Texte de l'offre"
            name="text"
            hint="Collez l'annonce entière : missions, profil recherché, conditions"
            rows={14}
            value={v.text}
            error={f.errorOf("text")}
            onChange={(e) => f.set("text", e.currentTarget.value)}
            className="sm:col-span-2"
          />
        </div>
        <EditorFooter
          form={f}
          notSaved="L'offre n'a pas été enregistrée"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer l'offre"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}
