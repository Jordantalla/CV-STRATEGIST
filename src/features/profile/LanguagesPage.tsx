import { useRef } from "react";
import { LANGUAGE_LIMITS, validateLanguage, type LanguageValues } from "../../core/profile/sections";
import { CEFR_LEVELS, languages, OVERALL_LEVELS, type Language } from "../../lib/ipc";
import { SelectField, TextField } from "../../ui/Field";
import { EditorFooter, EditorFrame, EntriesPage, useEntryForm, type EditorCallbacks } from "./entries";

type Cefr = (typeof CEFR_LEVELS)[number];
type Overall = (typeof OVERALL_LEVELS)[number];

/** Intitulés officiels des niveaux du CECRL. */
const CEFR_NAME: Record<Cefr, string> = {
  C2: "Maîtrise",
  C1: "Autonome",
  B2: "Avancé ou indépendant",
  B1: "Niveau seuil",
  A2: "Intermédiaire ou de survie",
  A1: "Introductif ou découverte",
};
const overallLabel = (l: Overall) => (l === "native" ? "Langue maternelle" : `${l} — ${CEFR_NAME[l]}`);

const SKILLS = [
  { key: "listening", label: "Compréhension orale" },
  { key: "speaking", label: "Expression orale" },
  { key: "reading", label: "Compréhension écrite" },
  { key: "writing", label: "Expression écrite" },
] as const;

function toValues(l: Language | null): LanguageValues {
  return {
    name: l?.name ?? "",
    overallLevel: l?.overallLevel ?? "",
    listening: l?.listening ?? "",
    speaking: l?.speaking ?? "",
    reading: l?.reading ?? "",
    writing: l?.writing ?? "",
    certification: l?.certification ?? "",
  };
}

const API = { list: languages.list, remove: languages.remove };

/** Rubrique « Langues » du profil (cahier des charges §4.1 H), avec le CECRL. */
export function LanguagesPage() {
  return (
    <EntriesPage
      route="profil/langues"
      title="Langues"
      description="Votre niveau dans chaque langue, selon le Cadre européen commun de référence (CECRL : A1 à C2) quand vous le connaissez. Laissez « Non précisé » plutôt que d'estimer."
      api={API}
      entity="la langue"
      nameOf={(l) => l.name}
      text={{
        add: "Ajouter une langue",
        saved: "Langue enregistrée.",
        deleted: "Langue supprimée.",
        loading: "Chargement des langues…",
        emptyTitle: "Aucune langue enregistrée.",
        emptyText: "Ajoutez aussi votre langue maternelle : les recruteurs la cherchent.",
        listLabel: "Langues enregistrées",
        deleteTitle: "Supprimer cette langue ?",
      }}
      deleteText={(l) => `« ${l.name} » sera supprimée de votre profil.`}
      renderMeta={(l) => <p>{l.overallLevel ? overallLabel(l.overallLevel) : "Niveau non précisé"}</p>}
      renderBody={(l) => {
        const detail = SKILLS.filter((s) => l[s.key]).map((s) => `${s.label} ${l[s.key] ?? ""}`);
        return (
          <>
            {detail.length > 0 && <p className="mt-1 text-ink">{detail.join(" · ")}</p>}
            {l.certification && (
              <p className="mt-1 text-ink">
                <span className="text-ink-muted">Certification : </span>
                {l.certification}
              </p>
            )}
          </>
        );
      }}
      renderEditor={(initial, callbacks) => <LanguageEditor key={initial?.id ?? "new"} initial={initial} {...callbacks} />}
    />
  );
}

function LanguageEditor({ initial, ...callbacks }: { initial: Language | null } & EditorCallbacks<Language>) {
  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial),
    validate: validateLanguage,
    order: ["name", "overallLevel", "certification"],
    limits: LANGUAGE_LIMITS,
    firstField: "name",
    message: (field, code) =>
      field !== "name"
        ? undefined
        : code === "required"
          ? "Indiquez la langue."
          : code === "duplicate"
            ? "Cette langue est déjà dans votre profil : modifiez l'entrée existante."
            : undefined,
    save: (v) => {
      const cefr = (x: string) => (x === "" ? null : (x as Cefr));
      const input = {
        name: v.name,
        overallLevel: v.overallLevel === "" ? null : (v.overallLevel as Overall),
        listening: cefr(v.listening),
        speaking: cefr(v.speaking),
        reading: cefr(v.reading),
        writing: cefr(v.writing),
        certification: v.certification.trim() || null,
      };
      return initial ? languages.update(initial.id, input) : languages.create(input);
    },
  });
  const v = f.values;

  return (
    <EditorFrame title={initial ? `Modifier la langue ${initial.name}` : "Nouvelle langue"}>
      <form ref={formRef} onSubmit={(e) => void f.onSubmit(e)} noValidate className="flex flex-col gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField
            label="Langue"
            name="name"
            hint="Exemple : Anglais"
            value={v.name}
            maxLength={LANGUAGE_LIMITS.name}
            error={f.errorOf("name")}
            onChange={(e) => f.set("name", e.currentTarget.value)}
          />
          <SelectField label="Niveau général" optional name="overallLevel" value={v.overallLevel} onChange={(e) => f.set("overallLevel", e.currentTarget.value)}>
            <option value="">Non précisé</option>
            {OVERALL_LEVELS.map((l) => (
              <option key={l} value={l}>
                {overallLabel(l)}
              </option>
            ))}
          </SelectField>
          <fieldset className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="mb-1 text-sm font-semibold text-ink">
              Détail par activité <span className="font-normal text-ink-muted">(facultatif)</span>
            </legend>
            {SKILLS.map((s) => (
              <SelectField key={s.key} label={s.label} name={s.key} value={v[s.key]} onChange={(e) => f.set(s.key, e.currentTarget.value)}>
                <option value="">Non précisé</option>
                {CEFR_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {`${l} — ${CEFR_NAME[l]}`}
                  </option>
                ))}
              </SelectField>
            ))}
          </fieldset>
          <TextField
            label="Certification"
            optional
            name="certification"
            hint="Test ou diplôme de langue, avec le score et l'année. Exemple : TOEIC 850 (2024)"
            value={v.certification}
            maxLength={LANGUAGE_LIMITS.certification}
            error={f.errorOf("certification")}
            onChange={(e) => f.set("certification", e.currentTarget.value)}
            className="sm:col-span-2"
          />
        </div>
        <EditorFooter
          form={f}
          notSaved="La langue n'a pas été enregistrée"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer la langue"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}
