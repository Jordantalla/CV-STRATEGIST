import { useSyncExternalStore } from "react";
import { resolveHash, type Resolved } from "./routing";

let navigations = 0;
const count = () => {
  navigations += 1;
};
window.addEventListener("hashchange", count);

/**
 * Vrai après au moins un changement de page. Au premier affichage, le focus
 * reste au début du document (le lien d'évitement est le premier arrêt).
 */
export const hasNavigated = () => navigations > 0;

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

const snapshot = () => window.location.hash;

/** Page demandée par l'adresse courante, mise à jour à chaque navigation. */
export function useRoute(): Resolved {
  return resolveHash(useSyncExternalStore(subscribe, snapshot));
}
