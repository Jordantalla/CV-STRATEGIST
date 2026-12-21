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

/** Départ en attente de confirmation : adresse visée ou fermeture de la fenêtre ; `null` sinon. */
export type Pending = { kind: "page"; hash: string } | { kind: "close"; close: () => void };
let pending: Pending | null = null;
const pendingListeners = new Set<() => void>();
const setPending = (value: Pending | null) => {
  pending = value;
  pendingListeners.forEach((l) => l());
};

window.addEventListener("hashchange", () => {
  const target = window.location.hash;
  if (!allowNext && blocker?.()) {
    window.history.replaceState(null, "", current);
    setPending({ kind: "page", hash: target });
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

/** La page affichée a des modifications non enregistrées. */
export const hasBlocker = () => blocker?.() ?? false;

/** Demande confirmation avant de fermer la fenêtre ; `close` est appelé si l'utilisateur confirme. */
export const askBeforeClosing = (close: () => void) => setPending({ kind: "close", close });

/** Départ demandé par l'utilisateur, en attente de confirmation. */
export function usePendingNavigation(): Pending | null {
  return useSyncExternalStore(
    (l) => {
      pendingListeners.add(l);
      return () => pendingListeners.delete(l);
    },
    () => pending,
  );
}

/** Confirme : quitte la page (ou l'application) sans enregistrer. */
export function confirmNavigation() {
  const target = pending;
  setPending(null);
  if (target === null) return;
  if (target.kind === "close") {
    target.close();
    return;
  }
  allowNext = true;
  window.location.hash = target.hash;
}

/** Annule : reste sur la page. */
export function cancelNavigation() {
  setPending(null);
}
