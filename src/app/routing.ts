/**
 * Navigation par l'adresse (`#/objectifs`) : le bouton Retour, le
 * rechargement et les liens fonctionnent sans bibliothèque de routage.
 * Ce module est pur (aucun accès au DOM) pour être testé seul.
 */

export const ROUTE_IDS = [
  "profil",
  "profil/formations",
  "profil/experiences",
  "profil/competences",
  "profil/certifications",
  "profil/projets",
  "profil/langues",
  "profil/a-completer",
  "objectifs",
  "importer",
  "apercu",
  "parametres",
] as const;
export type RouteId = (typeof ROUTE_IDS)[number];

export const DEFAULT_ROUTE: RouteId = "profil";

const isRouteId = (value: string): value is RouteId => (ROUTE_IDS as readonly string[]).includes(value);

/** Adresse d'une page, à utiliser dans `href`. */
export const hrefOf = (id: RouteId) => `#/${id}`;

export type Resolved = { kind: "page"; id: RouteId } | { kind: "default" } | { kind: "not-found"; path: string };

/**
 * Interprète `location.hash`. Une adresse vide mène à la page par défaut ;
 * une adresse inconnue est signalée (jamais une page vide).
 */
export function resolveHash(hash: string): Resolved {
  const path = hash.replace(/^#\/?/, "").replace(/\/+$/, "").toLowerCase();
  if (path === "") return { kind: "default" };
  if (isRouteId(path)) return { kind: "page", id: path };
  return { kind: "not-found", path: path.slice(0, 80) };
}
