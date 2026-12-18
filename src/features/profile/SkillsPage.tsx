import { useEffect, useRef, useState } from "react";
import { hrefOf } from "../../app/routing";
import { levelOutrunsMastery, SKILL_LIMITS, validateSkill, type SkillValues } from "../../core/profile/sections";
import { userMessage } from "../../lib/errors";
import {
  certifications,
  DECLARED_LEVELS,
  education,
  experiences,
  projects,
  SKILL_CATEGORIES,
  skills,
  type Evidence,
  type Skill,
  type SourceType,
} from "../../lib/ipc";
import { CheckboxField, RadioGroup, SelectField, TextAreaField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { EditorFooter, EditorFrame, EntriesPage, useEntryForm, type EditorCallbacks } from "./entries";

type Category = Skill["category"];
type Level = NonNullable<Skill["declaredLevel"]>;
type Mastery = Skill["masteryStatus"];

const CATEGORY_LABEL: Record<Category, string> = {
  technical: "Compétences techniques",
  it: "Compétences informatiques",
  business: "Compétences métier",
  organizational: "Compétences organisationnelles",
  behavioral: "Compétences comportementales",
};
const LEVEL_LABEL: Record<Level, string> = {
  beginner: "Débutant",
  intermediate: "Intermédiaire",
  operational: "Opérationnel",
  advanced: "Avancé",
  expert: "Expert",
};
const MASTERY_OPTIONS: { value: Mastery; label: string }[] = [
  { value: "theoretical", label: "Étudiée théoriquement" },
  { value: "lab", label: "Pratiquée en laboratoire" },
  { value: "project", label: "Utilisée en projet" },
  { value: "professional", label: "Utilisée professionnellement" },
  { value: "learning", label: "En cours d'apprentissage" },
];
const MASTERY_LABEL = Object.fromEntries(MASTERY_OPTIONS.map((o) => [o.value, o.label])) as Record<Mastery, string>;

const GROUPS: { type: SourceType; label: string; route: "profil/experiences" | "profil/projets" | "profil/formations" | "profil/certifications" }[] = [
  { type: "experience", label: "Expériences", route: "profil/experiences" },
  { type: "project", label: "Projets", route: "profil/projets" },
  { type: "education", label: "Formations", route: "profil/formations" },
  { type: "certification", label: "Certifications", route: "profil/certifications" },
];
const SINGULAR: Record<SourceType, string> = { experience: "Expérience", project: "Projet", education: "Formation", certification: "Certification" };

interface SourceOption {
  key: string;
  type: SourceType;
  id: string;
  label: string;
}
type Sources = { kind: "loading" } | { kind: "ready"; options: SourceOption[] } | { kind: "error"; message: string };

const keyOf = (e: Evidence) => `${e.sourceType}:${e.sourceId}`;

/** Sources possibles d'un justificatif : tout ce que contient le profil. */
async function loadSources(): Promise<SourceOption[]> {
  const [exp, proj, edu, cert] = await Promise.all([experiences.list(), projects.list(), education.list(), certifications.list()]);
  const opt = (type: SourceType, id: string, label: string) => ({ key: `${type}:${id}`, type, id, label });
  return [
    ...exp.map((e) => opt("experience", e.id, e.organization ? `${e.title} — ${e.organization}` : e.title)),
    ...proj.map((p) => opt("project", p.id, p.name)),
    ...edu.map((e) => opt("education", e.id, e.degree ? `${e.degree} — ${e.institution}` : e.institution)),
    ...cert.map((c) => opt("certification", c.id, c.name)),
  ];
}

function toValues(s: Skill | null): SkillValues & { evidence: string[] } {
  return {
    name: s?.name ?? "",
    category: s?.category ?? "",
    declaredLevel: s?.declaredLevel ?? "",
    masteryStatus: s?.masteryStatus ?? "",
    usageContext: s?.usageContext ?? "",
    evidence: s?.evidence.map(keyOf) ?? [],
  };
}

const API = { list: skills.list, remove: skills.remove };

/** Rubrique « Compétences » du profil (cahier des charges §4.1 E). */
export function SkillsPage() {
  const [sources, setSources] = useState<Sources>({ kind: "loading" });
  useEffect(() => {
    let cancelled = false;
    loadSources().then(
      (options) => !cancelled && setSources({ kind: "ready", options }),
      (error: unknown) => !cancelled && setSources({ kind: "error", message: userMessage(error) }),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const labelOf = (e: Evidence) => {
    const found = sources.kind === "ready" ? sources.options.find((o) => o.key === keyOf(e)) : undefined;
    return found ? `${SINGULAR[e.sourceType]} : ${found.label}` : SINGULAR[e.sourceType];
  };

  return (
    <EntriesPage
      route="profil/competences"
      title="Compétences"
      description="Pour chaque compétence, distinguez le niveau que vous déclarez de la façon dont vous l'avez réellement pratiquée, et reliez-la à ce qui le prouve : une expérience, un projet, une formation ou une certification."
      api={API}
      entity="la compétence"
      nameOf={(s) => s.name}
      groupOf={(s) => CATEGORY_LABEL[s.category]}
      text={{
        add: "Ajouter une compétence",
        saved: "Compétence enregistrée.",
        deleted: "Compétence supprimée.",
        loading: "Chargement des compétences…",
        emptyTitle: "Aucune compétence enregistrée.",
        emptyText: "Ajoutez vos compétences par catégorie. Les langues ont leur propre rubrique.",
        listLabel: "Compétences enregistrées",
        deleteTitle: "Supprimer cette compétence ?",
      }}
      deleteText={(s) => `« ${s.name} » sera supprimée de votre profil. Ses justificatifs (expériences, projets…) restent intacts.`}
      renderMeta={(s) => <p>{[s.declaredLevel ? LEVEL_LABEL[s.declaredLevel] : null, MASTERY_LABEL[s.masteryStatus]].filter(Boolean).join(" · ")}</p>}
      renderBody={(s) => (
        <>
          {s.usageContext && <p className="mt-1 text-ink">{s.usageContext}</p>}
          {s.evidence.length > 0 ? (
            <p className="mt-1 text-ink">
              <span className="text-ink-muted">Justifiée par : </span>
              {s.evidence.map(labelOf).join(" ; ")}
            </p>
          ) : (
            <Notice tone="warning" className="mt-1">
              Aucun justificatif : reliez-la à une expérience, un projet, une formation ou une certification.
            </Notice>
          )}
        </>
      )}
      renderEditor={(initial, callbacks) => <SkillEditor key={initial?.id ?? "new"} initial={initial} sources={sources} {...callbacks} />}
    />
  );
}

function SkillEditor({ initial, sources, ...callbacks }: { initial: Skill | null; sources: Sources } & EditorCallbacks<Skill>) {
  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial),
    validate: validateSkill,
    order: ["name", "category", "masteryStatus", "declaredLevel", "usageContext"],
    limits: SKILL_LIMITS,
    firstField: "name",
    message: (field, code) =>
      field === "masteryStatus" && code === "required"
        ? "Indiquez comment vous avez pratiqué cette compétence."
        : field === "category" && code === "required"
          ? "Choisissez la catégorie de la compétence."
          : field === "name" && code === "required"
            ? "Indiquez le nom de la compétence."
            : field === "name" && code === "duplicate"
              ? "Cette compétence est déjà dans votre profil : modifiez l'entrée existante."
              : undefined,
    save: (v) => {
      const options = sources.kind === "ready" ? sources.options : [];
      // Ordre des justificatifs : celui des sources à l'écran.
      const evidence = options.filter((o) => v.evidence.includes(o.key)).map((o) => ({ sourceType: o.type, sourceId: o.id }));
      const input = {
        name: v.name,
        category: v.category as Category,
        declaredLevel: v.declaredLevel === "" ? null : (v.declaredLevel as Level),
        masteryStatus: v.masteryStatus as Mastery,
        usageContext: v.usageContext.trim() || null,
        evidence,
      };
      return initial ? skills.update(initial.id, input) : skills.create(input);
    },
  });
  const v = f.values;
  const toggle = (key: string, on: boolean) => f.set("evidence", on ? [...v.evidence, key] : v.evidence.filter((k) => k !== key));

  return (
    <EditorFrame title={initial ? `Modifier la compétence ${initial.name}` : "Nouvelle compétence"}>
      <form ref={formRef} onSubmit={(e) => void f.onSubmit(e)} noValidate className="flex flex-col gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField
            label="Compétence"
            name="name"
            hint="Exemple : EBIOS Risk Manager"
            value={v.name}
            maxLength={SKILL_LIMITS.name}
            error={f.errorOf("name")}
            onChange={(e) => f.set("name", e.currentTarget.value)}
          />
          <SelectField label="Catégorie" name="category" value={v.category} error={f.errorOf("category")} onChange={(e) => f.set("category", e.currentTarget.value)}>
            <option value="">Choisir…</option>
            {SKILL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </SelectField>
          <RadioGroup
            legend="Pratique réelle"
            name="masteryStatus"
            hint="Comment vous avez réellement utilisé cette compétence."
            options={MASTERY_OPTIONS}
            value={v.masteryStatus as Mastery | ""}
            error={f.errorOf("masteryStatus")}
            onChange={(value) => f.set("masteryStatus", value)}
            className="sm:col-span-2"
          />
          <SelectField label="Niveau déclaré" optional name="declaredLevel" value={v.declaredLevel} onChange={(e) => f.set("declaredLevel", e.currentTarget.value)}>
            <option value="">Non précisé</option>
            {DECLARED_LEVELS.map((l) => (
              <option key={l} value={l}>
                {LEVEL_LABEL[l]}
              </option>
            ))}
          </SelectField>
          <div aria-live="polite" className="self-end">
            {levelOutrunsMastery(v.declaredLevel, v.masteryStatus) && (
              <Notice tone="warning">Un niveau avancé sans pratique réelle risque d'être perçu comme trompeur.</Notice>
            )}
          </div>
          <TextAreaField
            label="Contexte d'utilisation"
            optional
            name="usageContext"
            rows={2}
            hint="Dans quel cadre, pour quoi faire. Exemple : analyse de risques sur un projet de messagerie"
            value={v.usageContext}
            maxLength={SKILL_LIMITS.usageContext}
            error={f.errorOf("usageContext")}
            onChange={(e) => f.set("usageContext", e.currentTarget.value)}
            className="sm:col-span-2"
          />
        </div>

        <fieldset className="flex max-w-3xl flex-col gap-2">
          <legend className="font-semibold text-ink">
            Justificatifs <span className="font-normal text-ink-muted">(facultatif)</span>
          </legend>
          <p className="-mt-1 text-sm text-ink-muted">Cochez ce qui prouve cette compétence dans votre profil.</p>
          {f.server?.field === "evidence" && (
            <Notice tone="danger" role="alert">
              {f.messageOf("evidence", f.server.code)}
            </Notice>
          )}
          {sources.kind === "loading" && <p className="text-ink-muted">Chargement des justificatifs possibles…</p>}
          {sources.kind === "error" && (
            <Notice tone="danger">Les justificatifs possibles n'ont pas pu être chargés : {sources.message}</Notice>
          )}
          {sources.kind === "ready" && sources.options.length === 0 && (
            <p className="text-ink-muted">
              Votre profil ne contient encore ni expérience, ni projet, ni formation, ni certification. Ajoutez-en dans les rubriques{" "}
              <a href={hrefOf("profil/experiences")} className="text-accent underline underline-offset-2">
                Expériences
              </a>{" "}
              ou{" "}
              <a href={hrefOf("profil/projets")} className="text-accent underline underline-offset-2">
                Projets
              </a>
              , puis revenez ici.
            </p>
          )}
          {sources.kind === "ready" &&
            GROUPS.map((g) => {
              const options = sources.options.filter((o) => o.type === g.type);
              if (options.length === 0) return null;
              return (
                <fieldset key={g.type} className="flex flex-col">
                  <legend className="text-sm font-semibold text-ink-muted">{g.label}</legend>
                  {options.map((o) => (
                    <CheckboxField
                      key={o.key}
                      label={o.label}
                      name="evidence"
                      checked={v.evidence.includes(o.key)}
                      onChange={(e) => toggle(o.key, e.currentTarget.checked)}
                    />
                  ))}
                </fieldset>
              );
            })}
        </fieldset>

        <EditorFooter
          form={f}
          notSaved="La compétence n'a pas été enregistrée"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer la compétence"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}
