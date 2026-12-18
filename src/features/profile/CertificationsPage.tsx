import { useRef } from "react";
import { EMPTY_DATE, formatDate, toParts } from "../../core/profile/dates";
import { CERTIFICATION_LIMITS, validateCertification, type CertificationValues } from "../../core/profile/sections";
import { certifications, type Certification } from "../../lib/ipc";
import { MonthYearField, RadioGroup, TextField } from "../../ui/Field";
import { EditorFooter, EditorFrame, EntriesPage, useEntryForm, type EditorCallbacks } from "./entries";

type Status = Certification["status"];

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "obtained", label: "Obtenue" },
  { value: "in_progress", label: "En cours" },
  { value: "planned", label: "Prévue" },
];
const STATUS_LABEL = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<Status, string>;

/** Sens de la date selon le statut. */
const DATE_LEGEND: Record<Status | "", string> = {
  obtained: "Date d'obtention",
  in_progress: "Date de début",
  planned: "Date prévue",
  "": "Date",
};

function toValues(c: Certification | null): CertificationValues {
  return {
    name: c?.name ?? "",
    issuer: c?.issuer ?? "",
    date: c ? toParts(c.date) : EMPTY_DATE,
    duration: c?.duration ?? "",
    credentialId: c?.credentialId ?? "",
    verificationUrl: c?.verificationUrl ?? "",
    status: c?.status ?? "",
  };
}

const API = { list: certifications.list, remove: certifications.remove };

/** Rubrique « Certifications » du profil (cahier des charges §4.1 F et §15.5). */
export function CertificationsPage() {
  return (
    <EntriesPage
      route="profil/certifications"
      title="Certifications"
      description="Certifications et formations complémentaires (cours en ligne, préparations), obtenues, en cours ou prévues. Chacune apparaîtra selon son statut réel."
      api={API}
      entity="la certification"
      nameOf={(c) => c.name}
      text={{
        add: "Ajouter une certification",
        saved: "Certification enregistrée.",
        deleted: "Certification supprimée.",
        loading: "Chargement des certifications…",
        emptyTitle: "Aucune certification enregistrée.",
        emptyText: "Ajoutez vos certifications et formations courtes, même en cours ou seulement prévues.",
        listLabel: "Certifications enregistrées",
        deleteTitle: "Supprimer cette certification ?",
      }}
      deleteText={(c) => `« ${c.name} » sera supprimée de votre profil, ainsi que les justificatifs de compétences qui la citent.`}
      renderMeta={(c) => (
        <>
          <p>{[c.issuer, c.duration].filter(Boolean).join(" · ")}</p>
          <p>{[STATUS_LABEL[c.status], c.date ? `${DATE_LEGEND[c.status].toLowerCase()} : ${formatDate(c.date)}` : null].filter(Boolean).join(" · ")}</p>
        </>
      )}
      renderBody={(c) =>
        (c.credentialId || c.verificationUrl) && (
          <p className="mt-1 text-ink">
            {[c.credentialId ? `N° ${c.credentialId}` : null, c.verificationUrl ? `Vérification : ${c.verificationUrl}` : null].filter(Boolean).join(" · ")}
          </p>
        )
      }
      renderEditor={(initial, callbacks) => <CertificationEditor key={initial?.id ?? "new"} initial={initial} {...callbacks} />}
    />
  );
}

const ORDER = ["name", "issuer", "status", "date", "duration", "credentialId", "verificationUrl"] as const;

function CertificationEditor({ initial, ...callbacks }: { initial: Certification | null } & EditorCallbacks<Certification>) {
  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial),
    validate: validateCertification,
    order: ORDER,
    limits: CERTIFICATION_LIMITS,
    firstField: "name",
    message: (field, code) =>
      field === "status" && code === "required" ? "Indiquez le statut de la certification : obtenue, en cours ou prévue." : undefined,
    save: (v, c) => {
      const input = {
        name: v.name,
        issuer: v.issuer.trim() || null,
        date: c.date,
        duration: v.duration.trim() || null,
        credentialId: v.credentialId.trim() || null,
        verificationUrl: v.verificationUrl.trim() || null,
        status: v.status as Status,
      };
      return initial ? certifications.update(initial.id, input) : certifications.create(input);
    },
  });
  const v = f.values;
  const text = (name: "name" | "issuer" | "duration" | "credentialId" | "verificationUrl") => ({
    name,
    value: v[name],
    maxLength: CERTIFICATION_LIMITS[name],
    error: f.errorOf(name),
    onChange: (e: { currentTarget: { value: string } }) => f.set(name, e.currentTarget.value),
  });

  return (
    <EditorFrame title={initial ? `Modifier la certification ${initial.name}` : "Nouvelle certification"}>
      <form ref={formRef} onSubmit={(e) => void f.onSubmit(e)} noValidate className="flex flex-col gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField label="Nom de la certification" hint="Le libellé exact. Exemple : ISO/IEC 27005 Risk Manager" className="sm:col-span-2" {...text("name")} />
          <TextField label="Organisme" optional hint="Qui délivre la certification ou la formation" {...text("issuer")} />
          <TextField label="Durée" optional hint="Exemple : 40 heures, 3 jours" {...text("duration")} />
          <RadioGroup
            legend="Statut"
            name="status"
            options={STATUS_OPTIONS}
            value={v.status as Status | ""}
            error={f.errorOf("status")}
            onChange={(value) => f.set("status", value)}
            className="sm:col-span-2"
          />
          <MonthYearField
            legend={DATE_LEGEND[v.status as Status | ""]}
            optional
            name="date"
            value={v.date}
            error={f.errorOf("date")}
            onChange={(d) => f.set("date", d)}
            className="sm:col-span-2"
          />
          <TextField label="Numéro de certification" optional spellCheck={false} {...text("credentialId")} />
          <TextField label="Lien de vérification" optional type="url" spellCheck={false} hint="Page publique où la certification peut être vérifiée" {...text("verificationUrl")} />
        </div>
        <EditorFooter
          form={f}
          notSaved="La certification n'a pas été enregistrée"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer la certification"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}
