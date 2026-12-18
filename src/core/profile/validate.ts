/**
 * Validation du profil maître côté interface : signale toutes les erreurs
 * d'un coup, avant l'envoi. Le processus natif reste l'autorité : ces règles
 * reproduisent celles de src-tauri/src/db/profile.rs (mêmes limites, mêmes codes).
 */

export type FieldCode = "too_long" | "format" | "scheme" | "domain";

/** Limites en caractères, identiques à celles du processus natif. */
export const LIMITS = {
  firstName: 80,
  lastName: 80,
  headline: 120,
  currentStatus: 120,
  field: 120,
  careerObjective: 1000,
  careerSummary: 2000,
  soughtPositionTypes: 200,
  mobility: 120,
  availability: 120,
  email: 254,
  phone: 30,
  city: 80,
  country: 80,
  linkedin: 300,
  github: 300,
  portfolio: 300,
  website: 300,
} as const;

export type ProfileField = keyof typeof LIMITS;

/** Nombre de caractères, comme Rust `chars().count()` (points de code). */
export const charCount = (text: string) => [...text].length;

const tooLong = (text: string, field: ProfileField) => charCount(text) > LIMITS[field];

export function emailCode(text: string): FieldCode | null {
  if (tooLong(text, "email")) return "too_long";
  const parts = text.split("@");
  if (parts.length !== 2) return "format";
  const [local = "", domain = ""] = parts;
  const domainOk =
    domain.includes(".") && domain.split(".").every((l) => l !== "") && /^[\p{L}\p{N}.-]+$/u.test(domain);
  if (local === "" || charCount(local) > 64 || /\s/u.test(text) || !domainOk) return "format";
  return null;
}

export function phoneCode(text: string): FieldCode | null {
  if (tooLong(text, "phone")) return "too_long";
  const allowed = /^\+?[0-9 .()-]*$/.test(text);
  const digits = text.replace(/[^0-9]/g, "").length;
  return allowed && digits >= 6 && digits <= 15 ? null : "format";
}

export type Site = "any" | "linkedin" | "github";

/** Renvoie l'adresse normalisée (https:// ajouté si absent) ou le code d'erreur. */
export function checkUrl(text: string, field: ProfileField, site: Site): { url: string } | { code: FieldCode } {
  return checkWebUrl(text, LIMITS[field], site);
}

/** Même règle que `checkUrl`, avec une limite donnée (liens des autres rubriques). */
export function checkWebUrl(text: string, max: number, site: Site = "any"): { url: string } | { code: FieldCode } {
  if (charCount(text) > max) return { code: "too_long" };
  if (/[\s\p{Cc}]/u.test(text)) return { code: "format" };
  const lower = text.toLowerCase();
  let normalized: string;
  let rest: string;
  if (lower.startsWith("https://")) [normalized, rest] = [text, lower.slice(8)];
  else if (lower.startsWith("http://")) [normalized, rest] = [text, lower.slice(7)];
  else if (lower.includes("://") || lower.startsWith("javascript:") || lower.startsWith("data:")) return { code: "scheme" };
  else [normalized, rest] = [`https://${text}`, lower];

  const authority = rest.split(/[/?#]/)[0] ?? "";
  const [host = "", ...port] = authority.split(":");
  const portOk = port.length === 0 || (port.length === 1 && /^[0-9]+$/.test(port[0] ?? ""));
  const hostOk =
    host.includes(".") &&
    host.split(".").every((l) => l !== "" && !l.startsWith("-") && !l.endsWith("-")) &&
    /^[a-z0-9.-]+$/.test(host);
  if (!hostOk || !portOk || charCount(normalized) > max) return { code: "format" };
  const siteOk =
    site === "any" ||
    (site === "linkedin" && (host === "linkedin.com" || host.endsWith(".linkedin.com"))) ||
    (site === "github" && (host === "github.com" || host === "www.github.com"));
  return siteOk ? { url: normalized } : { code: "domain" };
}

const URL_SITES: Partial<Record<ProfileField, Site>> = {
  linkedin: "linkedin",
  github: "github",
  portfolio: "any",
  website: "any",
};

/** Code d'erreur d'un champ (valeur déjà débarrassée des espaces autour), ou `null`. */
export function fieldCode(field: ProfileField, value: string): FieldCode | null {
  const text = value.trim();
  if (text === "") return null;
  if (field === "email") return emailCode(text);
  if (field === "phone") return phoneCode(text);
  const site = URL_SITES[field];
  if (site) {
    const r = checkUrl(text, field, site);
    return "code" in r ? r.code : null;
  }
  return tooLong(text, field) ? "too_long" : null;
}

/** Toutes les erreurs du formulaire, champ par champ. */
export function validateProfile(values: Record<ProfileField, string>): Partial<Record<ProfileField, FieldCode>> {
  const errors: Partial<Record<ProfileField, FieldCode>> = {};
  for (const field of Object.keys(LIMITS) as ProfileField[]) {
    const code = fieldCode(field, values[field]);
    if (code) errors[field] = code;
  }
  return errors;
}

/** Éléments utiles à un CV encore vides : affichés comme « à compléter », jamais imposés. */
export function missingEssentials(values: Record<ProfileField, string>): ("name" | "contact" | "headline")[] {
  const filled = (f: ProfileField) => values[f].trim() !== "";
  const missing: ("name" | "contact" | "headline")[] = [];
  if (!filled("firstName") || !filled("lastName")) missing.push("name");
  if (!filled("email") && !filled("phone")) missing.push("contact");
  if (!filled("headline")) missing.push("headline");
  return missing;
}
