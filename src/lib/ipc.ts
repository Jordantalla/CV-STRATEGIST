/**
 * Client IPC typé : seul point d'accès du frontend au processus natif.
 * Les écrans n'appellent jamais `invoke` directement, et chaque réponse
 * est validée avant usage (le processus natif est fiable, mais une
 * divergence de contrat doit échouer bruyamment plutôt qu'en silence).
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";

export class NativeUnavailableError extends Error {
  constructor() {
    super("Le processus natif n'est pas disponible (application lancée hors de Tauri).");
    this.name = "NativeUnavailableError";
  }
}

/** Erreur métier renvoyée par une commande (voir src-tauri/src/error.rs). */
const appErrorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("validation"), field: z.string(), code: z.string() }),
  z.object({ kind: z.literal("not_found") }),
  z.object({ kind: z.literal("storage") }),
  z.object({ kind: z.literal("render") }),
  z.object({ kind: z.literal("secret_store") }),
]);
export type AppErrorPayload = z.infer<typeof appErrorSchema>;

export class CommandError extends Error {
  readonly payload: AppErrorPayload;
  constructor(payload: AppErrorPayload) {
    super(`Commande refusée : ${payload.kind}`);
    this.name = "CommandError";
    this.payload = payload;
  }
}

async function call<T>(
  command: string,
  schema: z.ZodType<T>,
  args?: Record<string, unknown> | Uint8Array,
  headers?: Record<string, string>,
): Promise<T> {
  if (!isTauri()) throw new NativeUnavailableError();
  let raw: unknown;
  try {
    raw = await (headers ? invoke(command, args, { headers }) : invoke(command, args));
  } catch (error) {
    const parsed = appErrorSchema.safeParse(error);
    if (parsed.success) throw new CommandError(parsed.data);
    throw error;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Réponse inattendue de la commande « ${command} ».`);
  }
  return result.data;
}

// --- Application ------------------------------------------------------------

export const app = {
  /** Lève `NativeUnavailableError` hors de l'application de bureau. */
  assertNative: () => {
    if (!isTauri()) throw new NativeUnavailableError();
  },
  /** Ferme la fenêtre sans nouvelle demande. */
  close: () => call("app_close", z.null()),
};

const appInfoSchema = z.object({ name: z.string(), version: z.string() });
export type AppInfo = z.infer<typeof appInfoSchema>;

export const getAppInfo = () => call("app_info", appInfoSchema);

// --- Objectifs professionnels ----------------------------------------------

export const EXPERIENCE_LEVELS = ["student", "junior", "intermediate", "senior", "expert"] as const;
export const CONTRACT_TYPES = [
  "internship", "apprenticeship", "permanent", "fixed_term", "temporary", "freelance", "student_job",
] as const;

const jobTargetSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  sector: z.string().nullable(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable(),
  contractType: z.enum(CONTRACT_TYPES).nullable(),
  location: z.string().nullable(),
  description: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type JobTarget = z.infer<typeof jobTargetSchema>;

export interface JobTargetInput {
  title: string;
  sector?: string | null;
  experienceLevel?: (typeof EXPERIENCE_LEVELS)[number] | null;
  contractType?: (typeof CONTRACT_TYPES)[number] | null;
  location?: string | null;
  description?: string | null;
}

export const jobTargets = {
  list: () => call("job_target_list", z.array(jobTargetSchema)),
  create: (input: JobTargetInput) => call("job_target_create", jobTargetSchema, { input }),
  update: (id: string, input: JobTargetInput) => call("job_target_update", jobTargetSchema, { id, input }),
  remove: (id: string) => call("job_target_delete", z.null(), { id }),
};

// --- Profil maître (L2) -------------------------------------------------------

export const CONTACT_KINDS = ["email", "phone", "city", "country", "linkedin", "github", "portfolio", "website"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

const contactsSchema = z.object(
  Object.fromEntries(CONTACT_KINDS.map((k) => [k, z.string().nullable()])) as Record<ContactKind, z.ZodNullable<z.ZodString>>,
);

export const PROFILE_TEXT_FIELDS = [
  "firstName",
  "lastName",
  "headline",
  "currentStatus",
  "field",
  "careerObjective",
  "careerSummary",
  "soughtPositionTypes",
  "mobility",
  "availability",
] as const;
export type ProfileTextField = (typeof PROFILE_TEXT_FIELDS)[number];

const profileSchema = z.object({
  ...(Object.fromEntries(PROFILE_TEXT_FIELDS.map((f) => [f, z.string().nullable()])) as Record<
    ProfileTextField,
    z.ZodNullable<z.ZodString>
  >),
  contacts: contactsSchema,
  updatedAt: z.string().nullable(),
});
export type Profile = z.infer<typeof profileSchema>;

/** Saisie envoyée au processus natif, qui valide et normalise (espaces, https://). */
export type ProfileInput = Record<ProfileTextField, string | null> & { contacts: Record<ContactKind, string | null> };

export const profile = {
  get: () => call("profile_get", profileSchema),
  save: (input: ProfileInput) => call("profile_save", profileSchema, { input }),
};

// --- Formations et expériences (L3) --------------------------------------------

export const EDUCATION_STATUSES = ["obtained", "in_progress", "interrupted"] as const;
export type EducationStatus = (typeof EDUCATION_STATUSES)[number];

const educationSchema = z.object({
  id: z.string(),
  institution: z.string(),
  degree: z.string().nullable(),
  specialty: z.string().nullable(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  location: z.string().nullable(),
  description: z.string().nullable(),
  status: z.enum(EDUCATION_STATUSES),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Education = z.infer<typeof educationSchema>;

export interface EducationInput {
  institution: string;
  degree: string | null;
  specialty: string | null;
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  description: string | null;
  status: EducationStatus | null;
}

export const education = {
  list: () => call("education_list", z.array(educationSchema)),
  create: (input: EducationInput) => call("education_create", educationSchema, { input }),
  update: (id: string, input: EducationInput) => call("education_update", educationSchema, { id, input }),
  remove: (id: string) => call("education_delete", z.null(), { id }),
};

export const EXPERIENCE_KINDS = [
  "job",
  "internship",
  "apprenticeship",
  "academic_project",
  "personal_project",
  "volunteer",
  "freelance",
] as const;
export type ExperienceKind = (typeof EXPERIENCE_KINDS)[number];

export const ITEM_KINDS = ["mission", "responsibility", "achievement", "result"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

const experienceSchema = z.object({
  id: z.string(),
  kind: z.enum(EXPERIENCE_KINDS),
  title: z.string(),
  organization: z.string().nullable(),
  contractType: z.enum(CONTRACT_TYPES).nullable(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  isCurrent: z.boolean(),
  location: z.string().nullable(),
  tools: z.string().nullable(),
  items: z.array(z.object({ id: z.string(), kind: z.enum(ITEM_KINDS), text: z.string() })),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Experience = z.infer<typeof experienceSchema>;

export interface ExperienceInput {
  kind: ExperienceKind | null;
  title: string;
  organization: string | null;
  contractType: (typeof CONTRACT_TYPES)[number] | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  location: string | null;
  tools: string | null;
  /** Ordre du tableau = ordre d'affichage ; `id` absent pour un nouvel élément. */
  items: { id?: string; kind: ItemKind; text: string }[];
}

export const experiences = {
  list: () => call("experience_list", z.array(experienceSchema)),
  create: (input: ExperienceInput) => call("experience_create", experienceSchema, { input }),
  update: (id: string, input: ExperienceInput) => call("experience_update", experienceSchema, { id, input }),
  remove: (id: string) => call("experience_delete", z.null(), { id }),
};

// --- Compétences, certifications, projets, langues (L4) ------------------------

/** Liste, création, modification, suppression : le même contrat pour chaque rubrique. */
function crud<T, I>(prefix: string, schema: z.ZodType<T>) {
  return {
    list: () => call(`${prefix}_list`, z.array(schema)),
    create: (input: I) => call(`${prefix}_create`, schema, { input }),
    update: (id: string, input: I) => call(`${prefix}_update`, schema, { id, input }),
    remove: (id: string) => call(`${prefix}_delete`, z.null(), { id }),
  };
}

export const SKILL_CATEGORIES = ["technical", "it", "business", "organizational", "behavioral"] as const;
export const DECLARED_LEVELS = ["beginner", "intermediate", "operational", "advanced", "expert"] as const;
export const MASTERY_STATUSES = ["theoretical", "lab", "project", "professional", "learning"] as const;
export const SOURCE_TYPES = ["experience", "project", "education", "certification"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

const evidenceSchema = z.object({ sourceType: z.enum(SOURCE_TYPES), sourceId: z.string() });
export type Evidence = z.infer<typeof evidenceSchema>;

const skillSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(SKILL_CATEGORIES),
  declaredLevel: z.enum(DECLARED_LEVELS).nullable(),
  masteryStatus: z.enum(MASTERY_STATUSES),
  usageContext: z.string().nullable(),
  evidence: z.array(evidenceSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Skill = z.infer<typeof skillSchema>;
export interface SkillInput {
  name: string;
  category: Skill["category"] | null;
  declaredLevel: Skill["declaredLevel"];
  masteryStatus: Skill["masteryStatus"] | null;
  usageContext: string | null;
  evidence: Evidence[];
}
export const skills = crud<Skill, SkillInput>("skill", skillSchema);

export const CERTIFICATION_STATUSES = ["obtained", "in_progress", "planned"] as const;
const certificationSchema = z.object({
  id: z.string(),
  name: z.string(),
  issuer: z.string().nullable(),
  date: z.string().nullable(),
  duration: z.string().nullable(),
  credentialId: z.string().nullable(),
  verificationUrl: z.string().nullable(),
  status: z.enum(CERTIFICATION_STATUSES),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Certification = z.infer<typeof certificationSchema>;
export type CertificationInput = Omit<Certification, "id" | "createdAt" | "updatedAt" | "status"> & {
  status: Certification["status"] | null;
};
export const certifications = crud<Certification, CertificationInput>("certification", certificationSchema);

export const PROJECT_KINDS = ["personal", "academic"] as const;
export const PROJECT_STATUSES = ["in_development", "completed", "abandoned"] as const;
const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(PROJECT_KINDS),
  status: z.enum(PROJECT_STATUSES).nullable(),
  goal: z.string().nullable(),
  context: z.string().nullable(),
  description: z.string().nullable(),
  technologies: z.string().nullable(),
  contributions: z.string().nullable(),
  results: z.string().nullable(),
  repoUrl: z.string().nullable(),
  demoUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Project = z.infer<typeof projectSchema>;
export type ProjectInput = Omit<Project, "id" | "createdAt" | "updatedAt" | "kind"> & { kind: Project["kind"] | null };
export const projects = crud<Project, ProjectInput>("project", projectSchema);

export const CEFR_LEVELS = ["C2", "C1", "B2", "B1", "A2", "A1"] as const;
export const OVERALL_LEVELS = ["native", ...CEFR_LEVELS] as const;
const languageSchema = z.object({
  id: z.string(),
  name: z.string(),
  overallLevel: z.enum(OVERALL_LEVELS).nullable(),
  listening: z.enum(CEFR_LEVELS).nullable(),
  speaking: z.enum(CEFR_LEVELS).nullable(),
  reading: z.enum(CEFR_LEVELS).nullable(),
  writing: z.enum(CEFR_LEVELS).nullable(),
  certification: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Language = z.infer<typeof languageSchema>;
export type LanguageInput = Omit<Language, "id" | "createdAt" | "updatedAt">;
export const languages = crud<Language, LanguageInput>("language", languageSchema);

// --- Profil de démonstration et informations à compléter (L5) ---------------------

export const RUBRICS = ["identity", "education", "experience", "skill", "certification", "project", "language"] as const;
export type Rubric = (typeof RUBRICS)[number];

const demoStatusSchema = z.object({ items: z.number().int().nonnegative() });
export type DemoStatus = z.infer<typeof demoStatusSchema>;

const missingNoteSchema = z.object({
  id: z.string(),
  rubric: z.enum(RUBRICS),
  entityId: z.string().nullable(),
  note: z.string(),
});
export type MissingNote = z.infer<typeof missingNoteSchema>;

export const demo = {
  /** Ouvre la boîte de dialogue native ; le chemin ne transite jamais par l'interface. */
  load: () =>
    call(
      "demo_load",
      z.discriminatedUnion("outcome", [
        z.object({ outcome: z.literal("cancelled") }),
        z.object({ outcome: z.literal("loaded"), items: z.number().int().nonnegative() }),
      ]),
    ),
  status: () => call("demo_status", demoStatusSchema),
  remove: () => call("demo_remove", demoStatusSchema),
};

export const missingNotes = {
  list: () => call("missing_note_list", z.array(missingNoteSchema)),
  remove: (id: string) => call("missing_note_delete", z.null(), { id }),
};

// --- CV créés à partir du profil (L6) ------------------------------------------

/** Rubriques d'un CV ; chacune existe toujours, incluse ou non. */
export const CV_SECTION_KINDS = ["summary", "experience", "education", "projects", "certifications", "skills", "languages"] as const;
export type CvSectionKind = (typeof CV_SECTION_KINDS)[number];
export const CV_SOURCE_TYPES = ["experience", "education", "project", "certification", "skill", "language"] as const;
export type CvSourceType = (typeof CV_SOURCE_TYPES)[number];
/** Modèles de mise en page (D-022) ; l'ATS minimaliste est le modèle par défaut. */
export const CV_TEMPLATES = ["ats_minimal", "modern", "junior", "technical", "management", "experienced", "international"] as const;
export type CvTemplate = (typeof CV_TEMPLATES)[number];
/** Langue d'un CV (D-041) : celle des libellés fixes ; les textes restent ceux de l'utilisateur. */
export const CV_LANGUAGES = ["fr", "en"] as const;
export type CvLanguage = (typeof CV_LANGUAGES)[number];
export const BODY_FONTS = ["sans", "serif"] as const;
export const SPACINGS = ["compact", "normal", "airy"] as const;

/** Réglages de mise en page d'un CV (D-023) : valeurs fermées, vérifiées par Rust. */
const cvLayoutSchema = z.object({
  fontSize: z.number(),
  marginMm: z.number(),
  accent: z.string(),
  bodyFont: z.enum(BODY_FONTS),
  spacing: z.enum(SPACINGS),
  maxPages: z.number(),
});
export type CvLayout = z.infer<typeof cvLayoutSchema>;

const cvListItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  targetId: z.string().nullable(),
  targetTitle: z.string().nullable(),
  /** Offre pour laquelle le CV a été préparé (L20). */
  offerId: z.string().nullable(),
  offerTitle: z.string().nullable(),
  template: z.enum(CV_TEMPLATES),
  language: z.enum(CV_LANGUAGES),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CvListItem = z.infer<typeof cvListItemSchema>;

/** Texte propre à un CV ; `base` : texte du profil au moment de l'écriture (D-035). */
const ownTextSchema = z.object({ text: z.string(), base: z.string() });
export type OwnText = z.infer<typeof ownTextSchema>;
const itemTextSchema = ownTextSchema.extend({ itemId: z.string() });
export type ItemText = z.infer<typeof itemTextSchema>;
const cvTextsSchema = z.object({ headline: ownTextSchema.nullable(), summary: ownTextSchema.nullable() });

const cvDocumentSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** Offre pour laquelle ce CV a été préparé (L20), si elle existe encore. */
  offer: z.object({ id: z.string(), title: z.string() }).nullable(),
  targetId: z.string().nullable(),
  template: z.enum(CV_TEMPLATES),
  language: z.enum(CV_LANGUAGES),
  layout: cvLayoutSchema,
  texts: cvTextsSchema,
  contacts: z.array(z.enum(CONTACT_KINDS)),
  sections: z.array(
    z.object({
      kind: z.enum(CV_SECTION_KINDS),
      title: z.string(),
      included: z.boolean(),
      pageBreakBefore: z.boolean(),
      entries: z.array(
        z.object({
          id: z.string(),
          sourceType: z.enum(CV_SOURCE_TYPES),
          sourceId: z.string(),
          hiddenItems: z.array(z.string()),
          itemTexts: z.array(itemTextSchema),
          /** Intitulé propre à ce CV (L29). */
          titleText: ownTextSchema.nullable(),
        }),
      ),
    }),
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CvDocument = z.infer<typeof cvDocumentSchema>;

/** État complet d'un CV, enregistré en une fois (l'ordre des tableaux fait foi). */
export interface CvSaveInput {
  title: string;
  targetId: string | null;
  template: CvTemplate;
  language: CvLanguage;
  layout: CvLayout;
  texts: z.infer<typeof cvTextsSchema>;
  contacts: ContactKind[];
  sections: {
    kind: CvSectionKind;
    title: string;
    included: boolean;
    pageBreakBefore: boolean;
    entries: { sourceType: CvSourceType; sourceId: string; hiddenItems: string[]; itemTexts: ItemText[]; titleText: OwnText | null }[];
  }[];
}

export const cvs = {
  list: () => call("cv_list", z.array(cvListItemSchema)),
  get: (id: string) => call("cv_get", cvDocumentSchema, { id }),
  create: (input: { title: string; targetId: string | null; template: CvTemplate; language?: CvLanguage; start: "full" | "empty" }) =>
    call("cv_create", cvDocumentSchema, { input }),
  save: (id: string, input: CvSaveInput) => call("cv_save", cvDocumentSchema, { id, input }),
  remove: (id: string) => call("cv_delete", z.null(), { id }),
  /** Copie indépendante (sélection, ordre, mise en page) ; les versions ne sont pas copiées. */
  duplicate: (id: string) => call("cv_duplicate", cvDocumentSchema, { id }),
  /** CV ciblé : créé en une fois avec le contenu retenu, rattaché à l'offre. */
  createForOffer: (offerId: string, input: CvSaveInput) => call("cv_create_for_offer", cvDocumentSchema, { offerId, input }),
};

// --- Rendu des CV (P0.3) ------------------------------------------------------

export interface CvEntry {
  title: string;
  org: string | null;
  place: string | null;
  period: string;
  bullets: string[];
}

/** `breakBefore` : la rubrique commence sur une nouvelle page. */
export type CvSection =
  | { kind: "text"; title: string; text: string; breakBefore?: boolean | undefined }
  | { kind: "entries"; title: string; entries: CvEntry[]; breakBefore?: boolean | undefined }
  | { kind: "list"; title: string; items: string[]; breakBefore?: boolean | undefined };

export interface CvRenderData {
  /** Absent : modèle par défaut (ATS minimaliste). */
  template?: CvTemplate | undefined;
  lang: "fr" | "en";
  person: { name: string; headline: string | null; contacts: string[] };
  layout: { fontSize: number; marginMm: number; accent: string; maxPages: number; bodyFont?: CvLayout["bodyFont"] | undefined; spacing?: CvLayout["spacing"] | undefined };
  sections: CvSection[];
}

/** Contenu figé relu depuis une version : vérifié avant d'être affiché ou rendu. */
const renderEntrySchema = z.object({ title: z.string(), org: z.string().nullable(), place: z.string().nullable(), period: z.string(), bullets: z.array(z.string()) });
const renderDataSchema: z.ZodType<CvRenderData> = z.object({
  template: z.enum(CV_TEMPLATES).optional(),
  lang: z.enum(["fr", "en"]),
  person: z.object({ name: z.string(), headline: z.string().nullable(), contacts: z.array(z.string()) }),
  layout: z.object({
    fontSize: z.number(),
    marginMm: z.number(),
    accent: z.string(),
    maxPages: z.number(),
    bodyFont: z.enum(BODY_FONTS).optional(),
    spacing: z.enum(SPACINGS).optional(),
  }),
  sections: z.array(
    z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("text"), title: z.string(), text: z.string(), breakBefore: z.boolean().optional() }),
      z.object({ kind: z.literal("entries"), title: z.string(), entries: z.array(renderEntrySchema), breakBefore: z.boolean().optional() }),
      z.object({ kind: z.literal("list"), title: z.string(), items: z.array(z.string()), breakBefore: z.boolean().optional() }),
    ]),
  ),
});

// --- Versions des CV (L9) -------------------------------------------------------

export const VERSION_LABEL_MAX = 80;
export const VERSIONS_MAX = 100;

const versionSummarySchema = z.object({ id: z.string(), cvId: z.string(), label: z.string(), createdAt: z.string() });
export type CvVersionSummary = z.infer<typeof versionSummarySchema>;

const cvStateSchema: z.ZodType<CvSaveInput> = z.object({
  title: z.string(),
  targetId: z.string().nullable(),
  template: z.enum(CV_TEMPLATES),
  // Absents des versions enregistrées avant L28 et L29.
  language: z.enum(CV_LANGUAGES).default("fr"),
  layout: cvLayoutSchema,
  texts: cvTextsSchema,
  contacts: z.array(z.enum(CONTACT_KINDS)),
  sections: z.array(
    z.object({
      kind: z.enum(CV_SECTION_KINDS),
      title: z.string(),
      included: z.boolean(),
      pageBreakBefore: z.boolean(),
      entries: z.array(
        z.object({
          sourceType: z.enum(CV_SOURCE_TYPES),
          sourceId: z.string(),
          hiddenItems: z.array(z.string()),
          itemTexts: z.array(itemTextSchema),
          titleText: ownTextSchema.nullable().default(null),
        }),
      ),
    }),
  ),
});

/** Importance d'une exigence dans l'offre. */
export const IMPORTANCES = ["mandatory", "desired", "complementary", "to_confirm"] as const;

/** Rapport ATS (§7.5), recalculé dans l'éditeur et figé avec chaque version (L21). */
const atsFindingSchema = z.object({
  /** Identifiant stable de la règle (tests, regroupement). */
  rule: z.string(),
  severity: z.enum(["blocking", "warning", "suggestion"]),
  category: z.enum(["contacts", "sections", "titles", "dates", "layout", "text", "writing"]),
  /** Ce qui ne va pas, en clair, puis ce que l'utilisateur peut faire. */
  message: z.string(),
  action: z.string(),
  /** Rubrique concernée, pour y mener l'utilisateur. */
  section: z.enum(CV_SECTION_KINDS).optional(),
});
export type AtsFinding = z.infer<typeof atsFindingSchema>;
const atsKeywordSchema = z.object({
  term: z.string(),
  importance: z.enum(IMPORTANCES),
  /** Écrit sur le CV ; sinon : prouvé par le profil, déclaré sans preuve, ou manque réel. */
  state: z.enum(["present", "justified", "unproven", "absent"]),
  /** Pour un terme écrit : vide si le profil le prouve, sinon ce qui manque. */
  reason: z.string(),
  proofs: z.array(z.string()),
});
export type AtsKeyword = z.infer<typeof atsKeywordSchema>;
const atsReportSchema = z.object({
  structure: z.object({
    score: z.number(),
    findings: z.array(atsFindingSchema),
    /** `shown` : cochée et non vide ; `conventional` : titre reconnu. */
    sections: z.array(z.object({ kind: z.enum(CV_SECTION_KINDS), title: z.string(), shown: z.boolean(), conventional: z.boolean() })),
    /** Le texte extrait du PDF a été contrôlé (relecture faite). */
    textChecked: z.boolean(),
  }),
  /** `null` : pas d'offre, ou aucun terme comparable. `reachable` : avec les termes que le profil prouve. */
  keywords: z.object({ score: z.number(), reachable: z.number(), terms: z.array(atsKeywordSchema), skipped: z.array(z.string()) }).nullable(),
  /** Score `null` : aucun texte à lire. */
  writing: z.object({ score: z.number().nullable(), findings: z.array(atsFindingSchema) }),
  offer: z.object({ title: z.string(), stale: z.boolean() }).nullable(),
});
export type AtsReport = z.infer<typeof atsReportSchema>;

const versionSchema = versionSummarySchema.extend({
  state: cvStateSchema,
  render: renderDataSchema,
  /** `null` : version enregistrée avant L21. */
  // Un rapport que cette version de l'application ne sait pas lire ne doit pas
  // empêcher d'ouvrir le CV figé : il est traité comme absent.
  report: atsReportSchema.nullable().catch(null),
});
export type CvVersion = z.infer<typeof versionSchema>;

export const cvVersions = {
  list: (cvId: string) => call("cv_version_list", z.array(versionSummarySchema), { cvId }),
  /** Fige le CV tel qu'il est enregistré, avec son contenu résolu `render`. */
  create: (cvId: string, label: string, render: CvRenderData, report: AtsReport) =>
    call("cv_version_create", versionSummarySchema, { cvId, input: { label, render, report } }),
  get: (id: string) => call("cv_version_get", versionSchema, { id }),
  remove: (id: string) => call("cv_version_delete", z.null(), { id }),
};

const issueSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("overflow"), page_count: z.number(), max_pages: z.number() }),
  z.object({ code: z.literal("nearly_empty_last_page"), fill_ratio: z.number() }),
  z.object({ code: z.literal("font_too_small"), smallest_pt: z.number() }),
  z.object({ code: z.literal("outside_margins"), page: z.number(), excerpt: z.string() }),
  z.object({ code: z.literal("sparse_page"), page: z.number(), fill_ratio: z.number() }),
]);
export type LayoutIssue = z.infer<typeof issueSchema>;

const previewSchema = z.object({
  pages: z.array(z.string().startsWith("<svg")),
  issues: z.array(issueSchema),
  stats: z.object({ pageCount: z.number(), compileMs: z.number(), svgMs: z.number() }),
});
export type CvPreview = z.infer<typeof previewSchema>;

const layoutCheckSchema = z.object({ pageCount: z.number(), issues: z.array(issueSchema) });
export type LayoutCheck = z.infer<typeof layoutCheckSchema>;

const exportSchema = z.object({ saved: z.boolean(), fileName: z.string().nullable() });

export const cvRender = {
  preview: (data: CvRenderData) => call("cv_preview", previewSchema, { data }),
  /** Pages et problèmes de mise en page, sans aperçu : pour contrôler tous les CV d'un coup. */
  layoutCheck: (data: CvRenderData) => call("cv_layout_check", layoutCheckSchema, { data }),
  /** `fileName` : nom proposé dans la boîte d'enregistrement (sans extension, nettoyé par Rust). */
  exportPdf: (data: CvRenderData, fileName: string) => call("cv_export_pdf", exportSchema, { data, fileName }),
  /** Octets du PDF, transmis en binaire brut (ArrayBuffer). */
  pdfBytes: (data: CvRenderData) =>
    call("cv_pdf_bytes", z.instanceof(ArrayBuffer), { data }).then((b) => new Uint8Array(b)),
  /** Enregistre un .docx (octets bruts) via la boîte de dialogue native. */
  saveDocx: (bytes: Uint8Array, fileName: string) =>
    call("cv_save_docx", exportSchema, bytes, { "x-file-name": encodeURIComponent(fileName) }),
  /** Octets du dernier PDF exporté, relus sur le disque (contrôle après export). */
  lastPdfBytes: () => call("export_last_pdf_bytes", z.instanceof(ArrayBuffer)).then((b) => new Uint8Array(b)),
  /** Ouvre le dernier fichier exporté avec l'application associée. */
  openLast: () => call("export_open_last", z.null()),
  /** Affiche le dernier fichier exporté dans l'Explorateur. */
  revealLast: () => call("export_reveal_last", z.null()),
};

// --- Sauvegarde, restauration, export et suppression des données (L13) ---------

const backupPickSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cancelled") }),
  z.object({ kind: z.literal("picked"), fileName: z.string(), encrypted: z.boolean() }),
]);
export type BackupPick = z.infer<typeof backupPickSchema>;

const count = z.number().int().nonnegative();
const backupInfoSchema = z.object({
  createdAt: z.string(),
  appVersion: z.string(),
  counts: z.object({
    experiences: count,
    education: count,
    certifications: count,
    projects: count,
    skills: count,
    languages: count,
    targets: count,
    offers: count,
    cvs: count,
    versions: count,
    // Absent avant la 0.4.0.
    applications: count.default(0),
  }),
});
export type BackupInfo = z.infer<typeof backupInfoSchema>;

export const userData = {
  /** Fichier `.cvsbackup`, chiffré si une phrase de passe est donnée. */
  backup: (passphrase: string | null) => call("backup_create", exportSchema, { passphrase }),
  /** Choisit une sauvegarde ; son contenu reste côté Rust. */
  pickBackup: () => call("backup_pick", backupPickSchema),
  /** Vérifie entièrement la sauvegarde choisie, sans rien remplacer. */
  checkBackup: (passphrase: string | null) => call("backup_check", backupInfoSchema, { passphrase }),
  restore: () => call("backup_restore", z.null()),
  cancelRestore: () => call("backup_cancel", z.null()),
  exportJson: () => call("data_export_json", exportSchema),
  /** Efface la base, et une ancienne clé d'API s'il en reste une (D-039) ; `confirmation` est revérifiée par Rust. */
  deleteAll: (confirmation: string) => call("data_delete_all", z.object({ apiKeyCleared: z.boolean() }), { confirmation }),
};

// --- Import d'un CV existant -------------------------------------------------

const paragraphSchema = z.object({
  text: z.string(),
  heading: z.number().int().min(1).max(9).nullable(),
  listItem: z.boolean(),
});

const importPickSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cancelled") }),
  z.object({ kind: z.literal("pdf"), fileName: z.string(), size: z.number() }),
  z.object({ kind: z.literal("docx"), fileName: z.string(), size: z.number(), paragraphs: z.array(paragraphSchema) }),
  z.object({
    kind: z.literal("txt"),
    fileName: z.string(),
    size: z.number(),
    paragraphs: z.array(paragraphSchema),
    encoding: z.string(),
  }),
]);
export type ImportPick = z.infer<typeof importPickSchema>;

// --- Offres d'emploi (L15) ------------------------------------------------------

export const OFFER_SOURCES = ["text", "pdf", "docx", "txt"] as const;
const jobOfferSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  contractType: z.enum(CONTRACT_TYPES).nullable(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable(),
  targetId: z.string().nullable(),
  source: z.enum(OFFER_SOURCES),
  /** Texte venu de l'extérieur : toujours affiché comme du texte. */
  text: z.string(),
  /** Dernière vérification des exigences ; `reviewStale` : le texte a changé depuis. */
  reviewedAt: z.string().nullable(),
  reviewStale: z.boolean(),
  requirementCount: z.number(),
  mandatoryCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type JobOffer = z.infer<typeof jobOfferSchema>;
export type JobOfferInput = Omit<
  JobOffer,
  "id" | "createdAt" | "updatedAt" | "reviewedAt" | "reviewStale" | "requirementCount" | "mandatoryCount"
>;

export const REQUIREMENT_CATEGORIES = [
  "skill", "tool", "technology", "certification", "degree", "experience", "language", "quality", "mission",
] as const;
export type RequirementCategory = (typeof REQUIREMENT_CATEGORIES)[number];
export type Importance = (typeof IMPORTANCES)[number];

const requirementSchema = z.object({
  category: z.enum(REQUIREMENT_CATEGORIES),
  label: z.string(),
  /** Absente pour une mission seulement. */
  importance: z.enum(IMPORTANCES).nullable(),
  origin: z.enum(["rule", "user"]),
  /** Phrase de l'offre ; absente si l'exigence a été ajoutée à la main. */
  quote: z.string().nullable(),
});
export type Requirement = z.infer<typeof requirementSchema>;
const offerReviewSchema = z.object({ offer: jobOfferSchema, requirements: z.array(requirementSchema) });
export type OfferReview = z.infer<typeof offerReviewSchema>;
export type OfferReviewInput = Pick<JobOffer, "company" | "location" | "contractType" | "experienceLevel" | "text"> & {
  requirements: Requirement[];
};
const requirementTermSchema = z.object({ category: z.enum(REQUIREMENT_CATEGORIES), label: z.string() });

/** Poids de chaque critère du score, de 0 à 100 ; seul leur rapport compte. */
const weight = z.number().int().min(0).max(100);
const scoreWeightsSchema = z.object({ skills: weight, experience: weight, education: weight, tools: weight, certifications: weight, languages: weight });
export type ScoreWeights = z.infer<typeof scoreWeightsSchema>;

export const scoreWeights = {
  /** `null` : l'utilisateur garde les valeurs conseillées. */
  get: () => call("score_weights_get", scoreWeightsSchema.nullable()),
  save: (input: ScoreWeights) => call("score_weights_save", scoreWeightsSchema, { input }),
};

export const jobOffers = {
  ...crud<JobOffer, JobOfferInput>("job_offer", jobOfferSchema),
  /** Choix et contrôle d'un fichier ; le texte d'un PDF se lit avec `cvImport.pdfBytes`. */
  pick: () => call("offer_import_pick", importPickSchema),
  review: (id: string) => call("job_offer_review_get", offerReviewSchema, { id }),
  /** Remplace la vérification précédente, en une seule fois. */
  saveReview: (id: string, input: OfferReviewInput) => call("job_offer_review_save", offerReviewSchema, { id, input }),
  /** Termes ajoutés à la main dans les offres, à reconnaître dans les suivantes. */
  terms: () => call("job_requirement_terms", z.array(requirementTermSchema)),
};

// --- Candidatures (L24, D-040) -----------------------------------------------------

export const APPLICATION_STATUSES = [
  "to_prepare", "to_send", "sent", "waiting", "interview", "technical_test", "rejected", "offer_received", "abandoned",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

const applicationSchema = z.object({
  id: z.string(),
  company: z.string(),
  position: z.string(),
  location: z.string().nullable(),
  contractType: z.enum(CONTRACT_TYPES).nullable(),
  /** Adresse http(s) contrôlée par Rust ; affichée comme du texte. */
  offerUrl: z.string().nullable(),
  /** Dates « AAAA-MM-JJ ». */
  appliedOn: z.string().nullable(),
  offerId: z.string().nullable(),
  cvVersionId: z.string().nullable(),
  /** Nom du document envoyé, gardé si la version est supprimée. */
  cvLabel: z.string().nullable(),
  cvId: z.string().nullable(),
  coverLetter: z.string().nullable(),
  status: z.enum(APPLICATION_STATUSES),
  notes: z.string().nullable(),
  followUpOn: z.string().nullable(),
  nextAction: z.string().nullable(),
  history: z.array(z.object({ status: z.enum(APPLICATION_STATUSES), at: z.string() })),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Application = z.infer<typeof applicationSchema>;
export type ApplicationInput = Omit<Application, "id" | "cvLabel" | "cvId" | "history" | "createdAt" | "updatedAt">;

export const applications = {
  ...crud<Application, ApplicationInput>("application", applicationSchema),
  /** Ouvre le lien enregistré dans le navigateur par défaut ; Rust relit et revérifie l'adresse. */
  openUrl: (id: string) => call("application_open_url", z.null(), { id }),
};

// --- Import d'un CV ---------------------------------------------------------------

export const cvImport = {
  /** Boîte de dialogue native + validation du fichier par Rust. */
  pick: () => call("cv_import_pick", importPickSchema),
  /** Octets du PDF validé par `pick` (remis une seule fois). */
  pdfBytes: () => call("cv_import_pdf_bytes", z.instanceof(ArrayBuffer)).then((b) => new Uint8Array(b)),
  /** Enregistre ce qui a été validé dans l'écran de revue (L11) : une transaction, sans rien écraser. */
  save: (input: ProfileImportInput) => call("profile_import_save", importResultSchema, { input }),
};

/** Ce que l'utilisateur a validé : mêmes formats que la saisie manuelle. */
export interface ProfileImportInput {
  profile: ProfileInput | null;
  education: EducationInput[];
  experiences: ExperienceInput[];
  certifications: CertificationInput[];
  projects: ProjectInput[];
  skills: SkillInput[];
  languages: LanguageInput[];
}

const importResultSchema = z.object({
  identityFields: z.number().int(),
  identityKept: z.number().int(),
  education: z.number().int(),
  experiences: z.number().int(),
  certifications: z.number().int(),
  projects: z.number().int(),
  skills: z.number().int(),
  languages: z.number().int(),
  skipped: z.array(z.string()),
});
export type ProfileImportResult = z.infer<typeof importResultSchema>;

