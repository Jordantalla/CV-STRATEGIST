/**
 * Navigation par l'adresse (`#/objectifs`) : le bouton Retour, le
 * rechargement et les liens fonctionnent sans bibliothèque de routage.
 * Ce module est pur (aucun accès au DOM) pour être testé seul.
 */

export const ROUTE_IDS = [
  "accueil",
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
  "cv",
  "offres",
  "parcours",
  "candidatures",
  "parametres",
] as const;
export type RouteId = (typeof ROUTE_IDS)[number];

/** Page d'accueil : le tableau de bord (§9, L26). */
export const DEFAULT_ROUTE: RouteId = "accueil";

const isRouteId = (value: string): value is RouteId => (ROUTE_IDS as readonly string[]).includes(value);

/** Adresse d'une page, à utiliser dans `href`. */
export const hrefOf = (id: RouteId) => `#/${id}`;

/** Groupes de candidatures ouverts depuis le tableau de bord (L31), et leur adresse. */
const GROUP_SLUG = { active: "en-cours", interviews: "entretiens", due: "a-relancer" } as const;
export type ApplicationGroup = keyof typeof GROUP_SLUG;
export const applicationsHref = (group: ApplicationGroup) => `#/candidatures/${GROUP_SLUG[group]}`;
const GROUP_BY_SLUG = new Map(Object.entries(GROUP_SLUG).map(([g, slug]) => [`candidatures/${slug}`, g as ApplicationGroup]));

export type Resolved =
  | { kind: "page"; id: RouteId }
  | { kind: "applications"; group: ApplicationGroup }
  | { kind: "cv"; id: string; versionId?: string }
  | { kind: "offer"; id: string }
  | { kind: "match"; id: string }
  | { kind: "targeted"; id: string }
  | { kind: "default" }
  | { kind: "not-found"; path: string };

/** Adresse d'un CV : `#/cv/<identifiant>`. */
export const cvHref = (id: string) => `#/cv/${id}`;

/** Version figée d'un CV, ouverte dans l'éditeur : `#/cv/<cv>/versions/<version>`. */
export const versionHref = (cvId: string, versionId: string) => `#/cv/${cvId}/versions/${versionId}`;

/** Exigences d'une offre : `#/offres/<identifiant>`. */
export const offerHref = (id: string) => `#/offres/${id}`;

/** Correspondance d'une offre avec le profil. */
export const matchHref = (id: string) => `#/offres/${id}/correspondance`;

/** Préparation d'un CV pour une offre (L20). */
export const targetedHref = (id: string) => `#/offres/${id}/cv`;

const OFFER_VIEWS = { correspondance: "match", cv: "targeted" } as const;
const OFFER_VIEW = /^(.*)\/(correspondance|cv)$/;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const VERSION_PATH = new RegExp(`^cv/(${UUID})/versions/(${UUID})$`);
const DETAIL_PATH = /^(cv|offres)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/**
 * Interprète `location.hash`. Une adresse vide mène à la page par défaut ;
 * une adresse inconnue est signalée (jamais une page vide).
 */
export function resolveHash(hash: string): Resolved {
  const path = hash.replace(/^#\/?/, "").replace(/\/+$/, "").toLowerCase();
  if (path === "") return { kind: "default" };
  if (isRouteId(path)) return { kind: "page", id: path };
  const group = GROUP_BY_SLUG.get(path);
  if (group) return { kind: "applications", group };
  const version = VERSION_PATH.exec(path);
  if (version?.[1] && version[2]) return { kind: "cv", id: version[1], versionId: version[2] };
  const view = OFFER_VIEW.exec(path);
  const detail = DETAIL_PATH.exec(view?.[1] ?? path);
  if (view && detail?.[1] === "offres" && detail[2]) return { kind: OFFER_VIEWS[view[2] as keyof typeof OFFER_VIEWS], id: detail[2] };
  if (!view && detail?.[2]) return { kind: detail[1] === "cv" ? "cv" : "offer", id: detail[2] };
  return { kind: "not-found", path: path.slice(0, 80) };
}

/** Va à une adresse de l'application (passe par le garde de sortie, comme un lien). */
export function goTo(href: string) {
  window.location.hash = href;
}
