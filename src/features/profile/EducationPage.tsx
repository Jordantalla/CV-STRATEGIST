import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { EMPTY_DATE, formatPeriod, toParts } from "../../core/profile/dates";
import { EDUCATION_LIMITS, validateEducation, type EducationValues } from "../../core/profile/history";
import { fieldMessage, userMessage } from "../../lib/errors";
import { CommandError, education, type Education, type EducationStatus } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { MonthYearField, RadioGroup, TextAreaField, TextField } from "../../ui/Field";
import { EmptyState, PageHeader } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { DeleteDialog, EditorFrame, EntryRow, focusKey, ProfileTabs, useEntries } from "./entries";

const STATUS_OPTIONS: { value: EducationStatus; label: string }[] = [
  { value: "obtained", label: "Obtenu" },
  { value: "in_progress", label: "En cours" },
  { value: "interrupted", label: "Interrompu" },
];
const STATUS_LABEL = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<EducationStatus, string>;

const EMPTY: EducationValues = {
  institution: "",
  degree: "",
  specialty: "",
  status: "",
  start: EMPTY_DATE,
  end: EMPTY_DATE,
  location: "",
  description: "",
};

function toValues(e: Education): EducationValues {
  return {
    institution: e.institution,
    degree: e.degree ?? "",
    specialty: e.specialty ?? "",
    status: e.status,
    start: toParts(e.startDate),
    end: toParts(e.endDate),
    location: e.location ?? "",
    description: e.description ?? "",
  };
}

/** Intitulé d'une formation dans la liste et les messages. */
const titleOf = (e: Education) => e.degree ?? e.institution;

const API = { list: education.list, remove: education.remove };

/** Rubrique « Formations » du profil (cahier des charges §4.1 C). */
export function EducationPage() {
  const s = useEntries(API, { saved: "Formation enregistrée.", deleted: "Formation supprimée." });

  const header = (
    <>
      <PageHeader
        title="Formations"
        description="Vos diplômes et formations, obtenus, en cours ou interrompus. Indiquez le libellé exact du diplôme, tel qu'il figure sur l'attestation."
      />
      <ProfileTabs current="profil/formations" />
    </>
  );

  if (s.load.kind !== "ready") {
    return (
      <>
        {header}
        <div aria-live="polite">
          {s.load.kind === "loading" && <p className="text-ink-muted">Chargement des formations…</p>}
          {s.load.kind === "unavailable" && <DesktopOnly />}
          {s.load.kind === "error" && (
            <Notice tone="danger" variant="block">
              {s.load.message}
            </Notice>
          )}
        </div>
      </>
    );
  }

  const items = s.load.items;
  const editor = (initial: Education | null) => (
    <EducationEditor
      key={initial?.id ?? "new"}
      initial={initial}
      onDirtyChange={s.setDirty}
      onCancel={s.close}
      onSaved={(e) => void s.saved(e)}
    />
  );

  return (
    <>
      {header}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {s.editing === null && (
            <Button variant="primary" data-focus={focusKey.add} icon={<Plus aria-hidden="true" className="size-4" />} onClick={() => s.open("new")}>
              Ajouter une formation
            </Button>
          )}
          <div aria-live="polite" className="min-w-0">
            {s.notice && (
              <Notice tone={s.notice.ok ? "success" : "danger"} role={s.notice.ok ? "status" : "alert"}>
                {s.notice.text}
              </Notice>
            )}
          </div>
        </div>

        {s.editing === "new" && editor(null)}

        {items.length === 0 && s.editing === null ? (
          <EmptyState title="Aucune formation enregistrée.">
            Ajoutez vos diplômes, du plus récent au plus ancien. Une formation en cours compte aussi.
          </EmptyState>
        ) : (
          <ul aria-label="Formations enregistrées" className="flex flex-col">
            {items.map((item) =>
              s.editing === item.id ? (
                <li key={item.id} className="py-2">
                  {editor(item)}
                </li>
              ) : (
                <EntryRow
                  key={item.id}
                  id={item.id}
                  title={titleOf(item)}
                  meta={
                    <>
                      <p>{[item.degree ? item.institution : null, item.specialty, item.location].filter(Boolean).join(" · ")}</p>
                      <p>
                        {[formatPeriod(item.startDate, item.endDate), STATUS_LABEL[item.status]].filter(Boolean).join(" · ")}
                      </p>
                    </>
                  }
                  actions={
                    s.editing === null && (
                      <>
                        <Button
                          variant="tertiary"
                          data-focus={focusKey.edit(item.id)}
                          icon={<Pencil aria-hidden="true" className="size-4" />}
                          aria-label={`Modifier la formation ${titleOf(item)}`}
                          onClick={() => s.open(item.id)}
                        >
                          Modifier
                        </Button>
                        <Button
                          variant="danger-tertiary"
                          icon={<Trash2 aria-hidden="true" className="size-4" />}
                          aria-label={`Supprimer la formation ${titleOf(item)}`}
                          onClick={() => s.askDelete(item)}
                        >
                          Supprimer
                        </Button>
                      </>
                    )
                  }
                >
                  {item.description && <p className="mt-1 whitespace-pre-line text-ink">{item.description}</p>}
                </EntryRow>
              ),
            )}
          </ul>
        )}
      </div>

      {s.pendingDelete && (
        <DeleteDialog
          title="Supprimer cette formation ?"
          onCancel={s.cancelDelete}
          onConfirm={() => void s.confirmDelete()}
          busy={s.deleting}
        >
          « {titleOf(s.pendingDelete)} » sera supprimée de votre profil. Cette action est définitive.
        </DeleteDialog>
      )}
    </>
  );
}

type Field = keyof typeof EDUCATION_LIMITS | "status" | "startDate" | "endDate";
const ORDER: Field[] = ["institution", "degree", "specialty", "status", "startDate", "endDate", "location", "description"];

function EducationEditor({
  initial,
  onDirtyChange,
  onCancel,
  onSaved,
}: {
  initial: Education | null;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: (e: Education) => void;
}) {
  const start = initial ? toValues(initial) : EMPTY;
  const [values, setValues] = useState<EducationValues>(start);
  const [submitted, setSubmitted] = useState(false);
  const [server, setServer] = useState<{ field: string; code: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const initialJson = useRef(JSON.stringify(start));

  useEffect(() => {
    onDirtyChange(JSON.stringify(values) !== initialJson.current);
  }, [values, onDirtyChange]);

  // Le premier champ reçoit le focus à l'ouverture.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[name="institution"]')?.focus();
  }, []);

  const check = validateEducation(values);
  const errorOf = (field: Field): string | null => {
    const code = submitted ? check.errors[field] : undefined;
    if (code) return fieldMessage(field, code, (EDUCATION_LIMITS as Record<string, number>)[field]);
    if (server?.field === field) return fieldMessage(field, server.code, (EDUCATION_LIMITS as Record<string, number>)[field]);
    return null;
  };

  const set = <K extends keyof EducationValues>(key: K, value: EducationValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setServer(null);
    setFailure(null);
  };

  const focusField = (field: string) => {
    const name = field === "status" ? "status" : field;
    formRef.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSubmitted(true);
    setFailure(null);
    setServer(null);
    const first = ORDER.find((f) => check.errors[f]);
    if (first) {
      focusField(first);
      return;
    }
    setSaving(true);
    const input = {
      institution: values.institution,
      degree: values.degree.trim() || null,
      specialty: values.specialty.trim() || null,
      startDate: check.startDate,
      endDate: check.endDate,
      location: values.location.trim() || null,
      description: values.description.trim() || null,
      status: values.status as EducationStatus,
    };
    try {
      onSaved(initial ? await education.update(initial.id, input) : await education.create(input));
    } catch (error) {
      if (error instanceof CommandError && error.payload.kind === "validation") {
        setServer({ field: error.payload.field, code: error.payload.code });
        focusField(error.payload.field);
      } else {
        setFailure(userMessage(error)); // la saisie est conservée
      }
    } finally {
      setSaving(false);
    }
  }

  const ending = values.status === "in_progress" ? "Fin prévue" : "Fin";

  return (
    <EditorFrame title={initial ? `Modifier la formation ${titleOf(initial)}` : "Nouvelle formation"}>
      <form ref={formRef} onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField
            label="Établissement"
            name="institution"
            value={values.institution}
            maxLength={EDUCATION_LIMITS.institution}
            error={errorOf("institution")}
            onChange={(e) => set("institution", e.currentTarget.value)}
            className="sm:col-span-2"
          />
          <TextField
            label="Diplôme"
            optional
            name="degree"
            hint="Le libellé officiel. Exemple : Master Management des systèmes d'information"
            value={values.degree}
            maxLength={EDUCATION_LIMITS.degree}
            error={errorOf("degree")}
            onChange={(e) => set("degree", e.currentTarget.value)}
            className="sm:col-span-2"
          />
          <TextField
            label="Spécialité"
            optional
            name="specialty"
            value={values.specialty}
            maxLength={EDUCATION_LIMITS.specialty}
            error={errorOf("specialty")}
            onChange={(e) => set("specialty", e.currentTarget.value)}
          />
          <TextField
            label="Lieu"
            optional
            name="location"
            hint="Ville et pays"
            value={values.location}
            maxLength={EDUCATION_LIMITS.location}
            error={errorOf("location")}
            onChange={(e) => set("location", e.currentTarget.value)}
          />
          <RadioGroup
            legend="Statut"
            name="status"
            hint="Un diplôme en cours n'apparaîtra jamais comme obtenu."
            options={STATUS_OPTIONS}
            value={values.status as EducationStatus | ""}
            error={errorOf("status")}
            onChange={(v) => set("status", v)}
            className="sm:col-span-2"
          />
          <MonthYearField
            legend="Début"
            optional
            name="startDate"
            value={values.start}
            error={errorOf("startDate")}
            onChange={(v) => set("start", v)}
          />
          <MonthYearField
            legend={ending}
            optional
            name="endDate"
            value={values.end}
            error={errorOf("endDate")}
            onChange={(v) => set("end", v)}
          />
          <TextAreaField
            label="Description"
            optional
            name="description"
            hint="Options, mémoire, mention, matières principales."
            rows={4}
            value={values.description}
            maxLength={EDUCATION_LIMITS.description}
            error={errorOf("description")}
            onChange={(e) => set("description", e.currentTarget.value)}
            className="sm:col-span-2"
          />
        </div>
        {submitted && Object.keys(check.errors).length > 0 && (
          <Notice tone="danger" role="alert">
            La formation n'a pas été enregistrée : corrigez les champs signalés.
          </Notice>
        )}
        {failure && (
          <Notice tone="danger" role="alert">
            {failure}
          </Notice>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="primary" loading={saving} loadingLabel="Enregistrement…">
            {initial ? "Enregistrer les modifications" : "Enregistrer la formation"}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={saving}>
            Annuler
          </Button>
        </div>
      </form>
    </EditorFrame>
  );
}
