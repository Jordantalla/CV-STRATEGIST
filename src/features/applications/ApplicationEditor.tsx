import { useRef } from "react";
import { hrefOf } from "../../app/routing";
import { APPLICATION_LIMITS, STATUS_LABEL, validateApplication, type ApplicationValues } from "../../core/applications/applications";
import { APPLICATION_STATUSES, applications, CONTRACT_TYPES, type Application, type ApplicationStatus, type JobOffer } from "../../lib/ipc";
import { SelectField, TextAreaField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { EditorFooter, EditorFrame, useEntryForm, type EditorCallbacks } from "../profile/entries";
import { CONTRACT_LABEL } from "../targets/labels";

/** Versions figées, regroupées par CV, à proposer comme « CV envoyé ». */
export interface VersionGroup {
  cvTitle: string;
  versions: { id: string; label: string; createdAt: string }[];
}

const toValues = (a: Application | null): ApplicationValues => ({
  company: a?.company ?? "",
  position: a?.position ?? "",
  location: a?.location ?? "",
  contractType: a?.contractType ?? "",
  offerUrl: a?.offerUrl ?? "",
  appliedOn: a?.appliedOn ?? "",
  offerId: a?.offerId ?? "",
  cvVersionId: a?.cvVersionId ?? "",
  coverLetter: a?.coverLetter ?? "",
  status: a?.status ?? "to_prepare",
  notes: a?.notes ?? "",
  followUpOn: a?.followUpOn ?? "",
  nextAction: a?.nextAction ?? "",
});

const ORDER = ["offerId", "company", "position", "location", "offerUrl", "status", "appliedOn", "followUpOn", "nextAction", "cvVersionId", "coverLetter", "notes"];
const versionDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const orNull = (s: string) => (s.trim() === "" ? null : s.trim());

export function ApplicationEditor({
  initial,
  offers,
  versions,
  ...callbacks
}: { initial: Application | null; offers: JobOffer[]; versions: VersionGroup[] } & EditorCallbacks<Application>) {
  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial),
    validate: validateApplication,
    order: ORDER,
    limits: APPLICATION_LIMITS,
    firstField: offers.length > 0 && !initial ? "offerId" : "company",
    message: (field, code) => {
      if (field === "notes" && code === "too_long") return `Les notes sont trop longues : ${APPLICATION_LIMITS.notes} caractères au plus.`;
      if (field === "offerUrl" && code === "format") return "Le lien de l'offre doit être une adresse web complète, commençant par https:// ou http:// (exemple : https://exemple.fr/offre).";
      return undefined;
    },
    save: (v) => {
      const input = {
        company: v.company,
        position: v.position,
        location: orNull(v.location),
        contractType: v.contractType === "" ? null : (v.contractType as (typeof CONTRACT_TYPES)[number]),
        offerUrl: orNull(v.offerUrl),
        appliedOn: v.appliedOn || null,
        offerId: v.offerId || null,
        cvVersionId: v.cvVersionId || null,
        coverLetter: orNull(v.coverLetter),
        status: v.status,
        notes: orNull(v.notes),
        followUpOn: v.followUpOn || null,
        nextAction: orNull(v.nextAction),
      };
      return initial ? applications.update(initial.id, input) : applications.create(input);
    },
  });
  const v = f.values;
  const linkedOffer = offers.find((o) => o.id === v.offerId);
  const offerGone = v.offerId !== "" && !linkedOffer;
  const hasVersions = versions.some((g) => g.versions.length > 0);

  /** Choisir une offre complète les champs encore vides ; rien de ce qui a été saisi n'est remplacé. */
  const chooseOffer = (id: string) => {
    const o = offers.find((x) => x.id === id);
    f.update((cur) => ({
      ...cur,
      offerId: id,
      ...(o && {
        company: cur.company || (o.company ?? ""),
        position: cur.position || o.title,
        location: cur.location || (o.location ?? ""),
        contractType: cur.contractType || (o.contractType ?? ""),
      }),
    }));
  };

  return (
    <EditorFrame title={initial ? `Modifier la candidature ${initial.position} — ${initial.company}` : "Nouvelle candidature"}>
      <form ref={formRef} onSubmit={(e) => void f.onSubmit(e)} noValidate className="flex flex-col gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          {(offers.length > 0 || v.offerId !== "") && (
            <SelectField
              label="Offre liée"
              optional
              name="offerId"
              hint="Choisir une offre complète l'entreprise, le poste, le lieu et le contrat s'ils sont vides"
              value={v.offerId}
              error={f.errorOf("offerId")}
              onChange={(e) => chooseOffer(e.currentTarget.value)}
              className="sm:col-span-2"
            >
              <option value="">Aucune</option>
              {offerGone && <option value={v.offerId}>Offre supprimée</option>}
              {offers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.company ? `${o.title} — ${o.company}` : o.title}
                </option>
              ))}
            </SelectField>
          )}
          <TextField
            label="Entreprise"
            name="company"
            value={v.company}
            maxLength={APPLICATION_LIMITS.company}
            error={f.errorOf("company")}
            onChange={(e) => f.set("company", e.currentTarget.value)}
          />
          <TextField
            label="Poste"
            name="position"
            value={v.position}
            maxLength={APPLICATION_LIMITS.position}
            error={f.errorOf("position")}
            onChange={(e) => f.set("position", e.currentTarget.value)}
          />
          <TextField
            label="Lieu"
            optional
            name="location"
            value={v.location}
            maxLength={APPLICATION_LIMITS.location}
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
          <TextField
            label="Lien de l'offre"
            optional
            type="url"
            inputMode="url"
            name="offerUrl"
            hint="Adresse complète, par exemple https://exemple.fr/offre"
            value={v.offerUrl}
            error={f.errorOf("offerUrl")}
            onChange={(e) => f.set("offerUrl", e.currentTarget.value)}
            className="sm:col-span-2"
          />
          <SelectField label="Statut" name="status" value={v.status} onChange={(e) => f.set("status", e.currentTarget.value as ApplicationStatus)}>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Date de candidature"
            optional
            type="date"
            name="appliedOn"
            min="1900-01-01"
            max="2100-12-31"
            value={v.appliedOn}
            error={f.errorOf("appliedOn")}
            onChange={(e) => f.set("appliedOn", e.currentTarget.value)}
          />
          <TextField
            label="Date de relance"
            optional
            type="date"
            name="followUpOn"
            min="1900-01-01"
            max="2100-12-31"
            hint="Signalée quand elle arrive ; rien ne change tout seul"
            value={v.followUpOn}
            error={f.errorOf("followUpOn")}
            onChange={(e) => f.set("followUpOn", e.currentTarget.value)}
          />
          <TextField
            label="Prochaine action"
            optional
            name="nextAction"
            hint="Par exemple : relancer par e-mail, préparer l'entretien"
            value={v.nextAction}
            maxLength={APPLICATION_LIMITS.nextAction}
            error={f.errorOf("nextAction")}
            onChange={(e) => f.set("nextAction", e.currentTarget.value)}
          />
          <div className="flex flex-col gap-2 sm:col-span-2">
            {hasVersions || v.cvVersionId !== "" ? (
              <SelectField
                label="CV envoyé"
                optional
                name="cvVersionId"
                hint="Une version figée : le document tel qu'il a été envoyé, même si le CV change ensuite"
                value={v.cvVersionId}
                error={f.errorOf("cvVersionId")}
                onChange={(e) => f.set("cvVersionId", e.currentTarget.value)}
              >
                <option value="">Aucun</option>
                {versions
                  .filter((g) => g.versions.length > 0)
                  .map((g) => (
                    <optgroup key={g.cvTitle} label={g.cvTitle}>
                      {g.versions.map((ver) => (
                        <option key={ver.id} value={ver.id}>
                          {ver.label} ({versionDay(ver.createdAt)})
                        </option>
                      ))}
                    </optgroup>
                  ))}
              </SelectField>
            ) : (
              <p className="text-sm text-ink-muted">
                <span className="font-semibold text-ink">CV envoyé :</span> aucune version enregistrée. Ouvrez un CV dans{" "}
                <a href={hrefOf("cv")} className="text-accent underline underline-offset-2">
                  Mes CV
                </a>{" "}
                et cliquez sur « Enregistrer une version » pour garder le document envoyé.
              </p>
            )}
            {initial && initial.cvVersionId === null && initial.cvLabel && v.cvVersionId === "" && (
              <Notice tone="warning">La version envoyée (« {initial.cvLabel} ») a été supprimée ; son nom reste noté ici.</Notice>
            )}
          </div>
          {/* Pas de `maxLength` : un collage trop long serait coupé sans prévenir. */}
          <TextAreaField
            label="Lettre de motivation"
            optional
            name="coverLetter"
            hint="Collez le texte envoyé"
            rows={6}
            value={v.coverLetter}
            error={f.errorOf("coverLetter")}
            onChange={(e) => f.set("coverLetter", e.currentTarget.value)}
            className="sm:col-span-2"
          />
          <TextAreaField
            label="Notes"
            optional
            name="notes"
            rows={4}
            value={v.notes}
            error={f.errorOf("notes")}
            onChange={(e) => f.set("notes", e.currentTarget.value)}
            className="sm:col-span-2"
          />
        </div>
        <EditorFooter
          form={f}
          notSaved="La candidature n'a pas été enregistrée"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer la candidature"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}
