import { useRef } from "react";
import { PROJECT_LIMITS, validateProject, type ProjectValues } from "../../core/profile/sections";
import { projects, PROJECT_STATUSES, type Project } from "../../lib/ipc";
import { RadioGroup, SelectField, TextAreaField, TextField } from "../../ui/Field";
import { EditorFooter, EditorFrame, EntriesPage, useEntryForm, type EditorCallbacks } from "./entries";

type Kind = Project["kind"];
type Status = NonNullable<Project["status"]>;

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: "personal", label: "Projet personnel" },
  { value: "academic", label: "Projet académique" },
];
const KIND_LABEL = Object.fromEntries(KIND_OPTIONS.map((o) => [o.value, o.label])) as Record<Kind, string>;
const STATUS_LABEL: Record<Status, string> = {
  in_development: "En développement",
  completed: "Terminé",
  abandoned: "Abandonné",
};

type TextKey = keyof typeof PROJECT_LIMITS;

function toValues(p: Project | null): ProjectValues {
  const t = (k: TextKey) => p?.[k] ?? "";
  return {
    name: t("name"),
    kind: p?.kind ?? "",
    status: p?.status ?? "",
    goal: t("goal"),
    context: t("context"),
    description: t("description"),
    technologies: t("technologies"),
    contributions: t("contributions"),
    results: t("results"),
    repoUrl: t("repoUrl"),
    demoUrl: t("demoUrl"),
  };
}

const API = { list: projects.list, remove: projects.remove };

/** Rubrique « Projets » du profil (cahier des charges §4.1 G). */
export function ProjectsPage() {
  return (
    <EntriesPage
      route="profil/projets"
      title="Projets"
      description="Projets personnels et académiques. Ils sont valorisés comme tels, jamais présentés comme des emplois. Un projet en développement reste présenté comme en développement."
      api={API}
      entity="le projet"
      nameOf={(p) => p.name}
      text={{
        add: "Ajouter un projet",
        saved: "Projet enregistré.",
        deleted: "Projet supprimé.",
        loading: "Chargement des projets…",
        emptyTitle: "Aucun projet enregistré.",
        emptyText: "Un projet personnel bien décrit (objectif, technologies, contributions) est un justificatif solide de vos compétences.",
        listLabel: "Projets enregistrés",
        deleteTitle: "Supprimer ce projet ?",
      }}
      deleteText={(p) => `« ${p.name} » sera supprimé de votre profil, ainsi que les justificatifs de compétences qui le citent.`}
      renderMeta={(p) => <p>{[KIND_LABEL[p.kind], p.status ? STATUS_LABEL[p.status] : null].filter(Boolean).join(" · ")}</p>}
      renderBody={(p) => (
        <div className="mt-1 flex flex-col gap-1 text-ink">
          {p.goal && <p className="whitespace-pre-line">{p.goal}</p>}
          {p.technologies && (
            <p>
              <span className="text-ink-muted">Technologies : </span>
              {p.technologies}
            </p>
          )}
          {/* Liens affichés en texte : les ouvrir quitterait l'application. */}
          {(p.repoUrl || p.demoUrl) && (
            <p className="break-all text-ink-muted">{[p.repoUrl ? `Code : ${p.repoUrl}` : null, p.demoUrl ? `Démonstration : ${p.demoUrl}` : null].filter(Boolean).join(" · ")}</p>
          )}
        </div>
      )}
      renderEditor={(initial, callbacks) => <ProjectEditor key={initial?.id ?? "new"} initial={initial} {...callbacks} />}
    />
  );
}

const ORDER = ["name", "kind", "status", "goal", "context", "description", "contributions", "results", "technologies", "repoUrl", "demoUrl"] as const;

function ProjectEditor({ initial, ...callbacks }: { initial: Project | null } & EditorCallbacks<Project>) {
  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial),
    validate: validateProject,
    order: ORDER,
    limits: PROJECT_LIMITS,
    firstField: "name",
    message: (field, code) => (field === "kind" && code === "required" ? "Choisissez le type de projet : personnel ou académique." : undefined),
    save: (v) => {
      const opt = (k: TextKey) => v[k].trim() || null;
      const input = {
        name: v.name,
        kind: v.kind as Kind,
        status: v.status === "" ? null : (v.status as Status),
        goal: opt("goal"),
        context: opt("context"),
        description: opt("description"),
        technologies: opt("technologies"),
        contributions: opt("contributions"),
        results: opt("results"),
        repoUrl: opt("repoUrl"),
        demoUrl: opt("demoUrl"),
      };
      return initial ? projects.update(initial.id, input) : projects.create(input);
    },
  });
  const v = f.values;
  const bind = (name: TextKey) => ({
    name,
    value: v[name],
    maxLength: PROJECT_LIMITS[name],
    error: f.errorOf(name),
    onChange: (e: { currentTarget: { value: string } }) => f.set(name, e.currentTarget.value),
  });

  return (
    <EditorFrame title={initial ? `Modifier le projet ${initial.name}` : "Nouveau projet"}>
      <form ref={formRef} onSubmit={(e) => void f.onSubmit(e)} noValidate className="flex flex-col gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField label="Nom du projet" className="sm:col-span-2" {...bind("name")} />
          <RadioGroup
            legend="Type de projet"
            name="kind"
            options={KIND_OPTIONS}
            value={v.kind as Kind | ""}
            error={f.errorOf("kind")}
            onChange={(value) => f.set("kind", value)}
          />
          <SelectField label="État" optional name="status" value={v.status} onChange={(e) => f.set("status", e.currentTarget.value)}>
            <option value="">Non précisé</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </SelectField>
          <TextAreaField label="Objectif" optional rows={2} hint="Le problème que le projet résout." className="sm:col-span-2" {...bind("goal")} />
          <TextAreaField label="Contexte" optional rows={2} hint="Cadre, durée, équipe ou travail seul." className="sm:col-span-2" {...bind("context")} />
          <TextAreaField label="Description" optional rows={4} className="sm:col-span-2" {...bind("description")} />
          <TextAreaField
            label="Contributions personnelles"
            optional
            rows={3}
            hint="Ce que vous avez fait vous-même, surtout dans un projet d'équipe."
            className="sm:col-span-2"
            {...bind("contributions")}
          />
          <TextAreaField
            label="Résultats"
            optional
            rows={3}
            hint="Seulement des résultats constatés ; ce qui reste à faire n'est pas un résultat."
            className="sm:col-span-2"
            {...bind("results")}
          />
          <TextField label="Technologies utilisées" optional hint="Séparées par des virgules" className="sm:col-span-2" {...bind("technologies")} />
          <TextField label="Lien du dépôt de code" optional type="url" spellCheck={false} hint="GitHub, GitLab…" {...bind("repoUrl")} />
          <TextField label="Lien de démonstration" optional type="url" spellCheck={false} {...bind("demoUrl")} />
        </div>
        <EditorFooter
          form={f}
          notSaved="Le projet n'a pas été enregistré"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer le projet"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}
