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

async function call<T>(command: string, schema: z.ZodType<T>, args?: Record<string, unknown>): Promise<T> {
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
