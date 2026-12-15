/**
 * Client IPC typé : seul point d'accès du frontend au processus natif.
 * Les écrans n'appellent jamais `invoke` directement.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";

export interface AppInfo {
  name: string;
  version: string;
}

export class NativeUnavailableError extends Error {
  constructor() {
    super("Le processus natif n'est pas disponible (application lancée hors de Tauri).");
    this.name = "NativeUnavailableError";
  }
}

function isAppInfo(value: unknown): value is AppInfo {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.name === "string" && typeof v.version === "string";
}

export async function getAppInfo(): Promise<AppInfo> {
  if (!isTauri()) throw new NativeUnavailableError();
  const result: unknown = await invoke("app_info");
  if (!isAppInfo(result)) {
    throw new Error("Réponse inattendue du processus natif.");
  }
  return result;
}
