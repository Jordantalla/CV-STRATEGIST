/**
 * Historique annuler / rétablir de l'éditeur (pur, sans React).
 * Des modifications successives d'un même champ (même `key`) à moins de
 * `COALESCE_MS` d'intervalle forment une seule étape : annuler une saisie
 * retire le mot ou la phrase tapés, pas une lettre.
 */
export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 1000;

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Dernière modification enregistrée : clé du champ et instant. */
  last: { key: string; at: number } | null;
}

export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], last: null });

/** Nouvel état ; `key` regroupe les frappes d'un même champ. Sans changement réel, rien n'est enregistré. */
export function record<T>(h: History<T>, next: T, same: (a: T, b: T) => boolean, key?: string, now = Date.now()): History<T> {
  if (same(h.present, next)) return h;
  const coalesce = key !== undefined && h.last?.key === key && now - h.last.at < COALESCE_MS && h.past.length > 0;
  const past = coalesce ? h.past : [...h.past, h.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [], last: key === undefined ? null : { key, at: now } };
}

export const canUndo = <T>(h: History<T>) => h.past.length > 0;
export const canRedo = <T>(h: History<T>) => h.future.length > 0;

export function undo<T>(h: History<T>): History<T> {
  const previous = h.past.at(-1);
  if (previous === undefined) return h;
  return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future], last: null };
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...future] = h.future;
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future, last: null };
}
