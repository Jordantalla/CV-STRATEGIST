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
): Promise<T> {
  if (!isTauri()) throw new NativeUnavailableError();
  let raw: unknown;
  try {
    raw = await invoke(command, args);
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

// --- Rendu des CV (P0.3) ------------------------------------------------------

export interface CvEntry {
  title: string;
  org: string | null;
  place: string | null;
  period: string;
  bullets: string[];
}

export type CvSection =
  | { kind: "text"; title: string; text: string }
  | { kind: "entries"; title: string; entries: CvEntry[] }
  | { kind: "list"; title: string; items: string[] };

export interface CvRenderData {
  lang: "fr" | "en";
  person: { name: string; headline: string | null; contacts: string[] };
  layout: { fontSize: number; marginMm: number; accent: string; maxPages: number };
  sections: CvSection[];
}

const issueSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("overflow"), page_count: z.number(), max_pages: z.number() }),
  z.object({ code: z.literal("nearly_empty_last_page"), fill_ratio: z.number() }),
  z.object({ code: z.literal("font_too_small"), smallest_pt: z.number() }),
  z.object({ code: z.literal("outside_margins"), page: z.number(), excerpt: z.string() }),
]);
export type LayoutIssue = z.infer<typeof issueSchema>;

const previewSchema = z.object({
  pages: z.array(z.string().startsWith("<svg")),
  issues: z.array(issueSchema),
  stats: z.object({ pageCount: z.number(), compileMs: z.number(), svgMs: z.number() }),
});
export type CvPreview = z.infer<typeof previewSchema>;

const exportSchema = z.object({ saved: z.boolean(), fileName: z.string().nullable() });

export const cvRender = {
  preview: (data: CvRenderData) => call("cv_preview", previewSchema, { data }),
  exportPdf: (data: CvRenderData) => call("cv_export_pdf", exportSchema, { data }),
  /** Octets du PDF, transmis en binaire brut (ArrayBuffer). */
  pdfBytes: (data: CvRenderData) =>
    call("cv_pdf_bytes", z.instanceof(ArrayBuffer), { data }).then((b) => new Uint8Array(b)),
  /** Enregistre un .docx (octets bruts) via la boîte de dialogue native. */
  saveDocx: (bytes: Uint8Array) => call("cv_save_docx", exportSchema, bytes),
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

export const cvImport = {
  /** Boîte de dialogue native + validation du fichier par Rust. */
  pick: () => call("cv_import_pick", importPickSchema),
  /** Octets du PDF validé par `pick` (remis une seule fois). */
  pdfBytes: () => call("cv_import_pdf_bytes", z.instanceof(ArrayBuffer)).then((b) => new Uint8Array(b)),
};

// --- Clé d'API (Gestionnaire d'identification Windows) ------------------------

const secretStatusSchema = z.object({ present: z.boolean(), hint: z.string().nullable() });
export type SecretStatus = z.infer<typeof secretStatusSchema>;

/** La valeur de la clé n'est jamais renvoyée : seulement sa présence et ses 4 derniers caractères. */
export const apiKey = {
  status: () => call("api_key_status", secretStatusSchema),
  save: (value: string) => call("api_key_save", secretStatusSchema, { value }),
  remove: () => call("api_key_delete", z.boolean()),
};
