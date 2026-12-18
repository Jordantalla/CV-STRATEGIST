import { useEffect, useSyncExternalStore } from "react";
import { resolveHash, type Resolved } from "./routing";

/*
 * Navigation et protection des modifications non enregistrées.
 *
 * Ce module écoute `hashchange` AVANT React (il est importé au démarrage) :
 * si une page a des modifications non enregistrées, il remet aussitôt
 * l'adresse précédente, de sorte que React ne voit jamais le changement,
 * puis demande confirmation. Cela couvre les liens du menu comme les
 * boutons Précédent/Suivant de la souris.
 */

let current = window.location.hash;
let navigations = 0;
let blocker: (() => boolean) | null = null;
let allowNext = false;

/** Navigation en attente de confirmation (adresse visée), ou `null`. */
let pending: string | null = null;
const pendingListeners = new Set<() => void>();
const setPending = (value: string | null) => {
  pending = value;
  pendingListeners.forEach((l) => l());
};

window.addEventListener("hashchange", () => {
  const target = window.location.hash;
  if (!allowNext && blocker?.()) {
    window.history.replaceState(null, "", current);
    setPending(target);
    return;
  }
  allowNext = false;
  current = target;
  navigations += 1;
});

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

/** Remplace l'adresse sans créer d'entrée d'historique ni déclencher la protection. */
export function replaceHash(hash: string) {
  window.history.replaceState(null, "", hash);
  current = hash;
}

/**
 * Tant que `dirty` est vrai, quitter la page demande confirmation.
 * Une seule page à la fois peut poser cette protection.
 */
export function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const check = () => true;
    blocker = check;
    return () => {
      if (blocker === check) blocker = null;
    };
  }, [dirty]);
}

/** Adresse que l'utilisateur essaie d'atteindre, en attente de confirmation. */
export function usePendingNavigation(): string | null {
  return useSyncExternalStore(
    (l) => {
      pendingListeners.add(l);
      return () => pendingListeners.delete(l);
    },
    () => pending,
  );
}

/** Confirme : quitte la page sans enregistrer. */
export function confirmNavigation() {
  const target = pending;
  setPending(null);
  if (target === null) return;
  allowNext = true;
  window.location.hash = target;
}

/** Annule : reste sur la page. */
export function cancelNavigation() {
  setPending(null);
}
