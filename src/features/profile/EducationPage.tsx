import { useRef } from "react";
import { EMPTY_DATE, formatPeriod, toParts } from "../../core/profile/dates";
import { EDUCATION_LIMITS, validateEducation, type EducationValues } from "../../core/profile/history";
import { education, type Education, type EducationStatus } from "../../lib/ipc";
import { MonthYearField, RadioGroup, TextAreaField, TextField } from "../../ui/Field";
import { EditorFooter, EditorFrame, EntriesPage, useEntryForm, type EditorCallbacks } from "./entries";

const STATUS_OPTIONS: { value: EducationStatus; label: string }[] = [
  { value: "obtained", label: "Obtenu" },
  { value: "in_progress", label: "En cours" },
  { value: "interrupted", label: "Interrompu" },
];
const STATUS_LABEL = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<EducationStatus, string>;

function toValues(e: Education | null): EducationValues {
  return {
    institution: e?.institution ?? "",
    degree: e?.degree ?? "",
    specialty: e?.specialty ?? "",
    status: e?.status ?? "",
    start: e ? toParts(e.startDate) : EMPTY_DATE,
    end: e ? toParts(e.endDate) : EMPTY_DATE,
    location: e?.location ?? "",
    description: e?.description ?? "",
  };
}

/** Intitulé d'une formation dans la liste et les messages. */
const titleOf = (e: Education) => e.degree ?? e.institution;

const API = { list: education.list, remove: education.remove };

/** Rubrique « Formations » du profil (cahier des charges §4.1 C). */
export function EducationPage() {
  return (
    <EntriesPage
      route="profil/formations"
      title="Formations"
      description="Vos diplômes et formations, obtenus, en cours ou interrompus. Indiquez le libellé exact du diplôme, tel qu'il figure sur l'attestation."
      api={API}
      entity="la formation"
      nameOf={titleOf}
      text={{
        add: "Ajouter une formation",
        saved: "Formation enregistrée.",
        deleted: "Formation supprimée.",
        loading: "Chargement des formations…",
        emptyTitle: "Aucune formation enregistrée.",
        emptyText: "Ajoutez vos diplômes, du plus récent au plus ancien. Une formation en cours compte aussi.",
        listLabel: "Formations enregistrées",
        deleteTitle: "Supprimer cette formation ?",
      }}
      deleteText={(e) => `« ${titleOf(e)} » sera supprimée de votre profil.`}
      renderMeta={(item) => (
        <>
          <p>{[item.degree ? item.institution : null, item.specialty, item.location].filter(Boolean).join(" · ")}</p>
          <p>{[formatPeriod(item.startDate, item.endDate), STATUS_LABEL[item.status]].filter(Boolean).join(" · ")}</p>
        </>
      )}
      renderBody={(item) => item.description && <p className="mt-1 whitespace-pre-line text-ink">{item.description}</p>}
      renderEditor={(initial, callbacks) => <EducationEditor key={initial?.id ?? "new"} initial={initial} {...callbacks} />}
    />
  );
}

const ORDER = ["institution", "degree", "specialty", "location", "status", "startDate", "endDate", "description"] as const;

function EducationEditor({ initial, ...callbacks }: { initial: Education | null } & EditorCallbacks<Education>) {
  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial),
    validate: validateEducation,
    order: ORDER,
    limits: EDUCATION_LIMITS,
    firstField: "institution",
    save: (v, c) => {
      const input = {
        institution: v.institution,
        degree: v.degree.trim() || null,
        specialty: v.specialty.trim() || null,
        startDate: c.startDate,
        endDate: c.endDate,
        location: v.location.trim() || null,
        description: v.description.trim() || null,
        status: v.status as EducationStatus,
      };
      return initial ? education.update(initial.id, input) : education.create(input);
    },
  });
  const v = f.values;

  return (
    <EditorFrame title={initial ? `Modifier la formation ${titleOf(initial)}` : "Nouvelle formation"}>
      <form ref={formRef} onSubmit={(e) => void f.onSubmit(e)} noValidate className="flex flex-col gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField
            label="Établissement"
            name="institution"
            value={v.institution}
            maxLength={EDUCATION_LIMITS.institution}
            error={f.errorOf("institution")}
            onChange={(e) => f.set("institution", e.currentTarget.value)}
            className="sm:col-span-2"
          />
          <TextField
            label="Diplôme"
            optional
            name="degree"
            hint="Le libellé officiel. Exemple : Master Management des systèmes d'information"
            value={v.degree}
            maxLength={EDUCATION_LIMITS.degree}
            error={f.errorOf("degree")}
            onChange={(e) => f.set("degree", e.currentTarget.value)}
            className="sm:col-span-2"
          />
          <TextField
            label="Spécialité"
            optional
            name="specialty"
            value={v.specialty}
            maxLength={EDUCATION_LIMITS.specialty}
            error={f.errorOf("specialty")}
            onChange={(e) => f.set("specialty", e.currentTarget.value)}
          />
          <TextField
            label="Lieu"
            optional
            name="location"
            hint="Ville et pays"
            value={v.location}
            maxLength={EDUCATION_LIMITS.location}
            error={f.errorOf("location")}
            onChange={(e) => f.set("location", e.currentTarget.value)}
          />
          <RadioGroup
            legend="Statut"
            name="status"
            hint="Un diplôme en cours n'apparaîtra jamais comme obtenu."
            options={STATUS_OPTIONS}
            value={v.status as EducationStatus | ""}
            error={f.errorOf("status")}
            onChange={(value) => f.set("status", value)}
            className="sm:col-span-2"
          />
          <MonthYearField legend="Début" optional name="startDate" value={v.start} error={f.errorOf("startDate")} onChange={(d) => f.set("start", d)} />
          <MonthYearField
            legend={v.status === "in_progress" ? "Fin prévue" : "Fin"}
            optional
            name="endDate"
            value={v.end}
            error={f.errorOf("endDate")}
            onChange={(d) => f.set("end", d)}
          />
          <TextAreaField
            label="Description"
            optional
            name="description"
            hint="Options, mémoire, mention, matières principales."
            rows={4}
            value={v.description}
            maxLength={EDUCATION_LIMITS.description}
            error={f.errorOf("description")}
            onChange={(e) => f.set("description", e.currentTarget.value)}
            className="sm:col-span-2"
          />
        </div>
        <EditorFooter
          form={f}
          notSaved="La formation n'a pas été enregistrée"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer la formation"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}
