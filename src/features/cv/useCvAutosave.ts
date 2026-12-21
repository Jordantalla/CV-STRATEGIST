import { useEffect, useRef, useState } from "react";
import { registerFlush } from "../../app/closing";
import { sameDraft } from "../../core/cv/draft";
import type { CvDraft } from "../../core/cv/resolve";
import { userMessage } from "../../lib/errors";
import { cvs } from "../../lib/ipc";

/** Délai après la dernière modification avant l'enregistrement automatique. */
export const AUTOSAVE_MS = 800;

export type SaveStatus =
  | { kind: "saved"; at: Date | null }
  | { kind: "pending" }
  | { kind: "invalid" }
  | { kind: "error"; message: string };

/**
 * Enregistrement automatique du CV (D-023) :
 * - peu après la dernière modification, et seulement si le brouillon est valide ;
 * - un seul enregistrement à la fois ; la réponse ne remplace jamais le brouillon
 *   (une saisie faite pendant l'envoi n'est pas perdue) ;
 * - en cas d'échec, pas de nouvelle tentative automatique en boucle : la prochaine
 *   modification ou le bouton « Réessayer » relance ;
 * - en quittant l'écran ou en fermant la fenêtre, une modification valide encore
 *   en attente est envoyée.
 */
export function useCvAutosave(id: string, initial: CvDraft, draft: CvDraft, valid: boolean) {
  const [saved, setSaved] = useState(initial);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{ message: string; draft: CvDraft } | null>(null);
  const inFlight = useRef<Promise<unknown> | null>(null);
  const latest = useRef({ draft, valid, saved });
  useEffect(() => {
    latest.current = { draft, valid, saved };
  });

  const dirty = !sameDraft(draft, saved);

  async function save(snapshot: CvDraft) {
    setSaving(true);
    const request = cvs.save(id, snapshot);
    inFlight.current = request;
    try {
      await request;
      setSaved(snapshot);
      setSavedAt(new Date());
      setFailure(null);
    } catch (error) {
      setFailure({ message: userMessage(error), draft: snapshot });
    } finally {
      inFlight.current = null;
      setSaving(false);
    }
  }

  const blocked = failure !== null && failure.draft === draft;
  useEffect(() => {
    if (!dirty || !valid || saving || blocked) return;
    const timer = window.setTimeout(() => void save(draft), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
    // `save` ne dépend que de `id` : inutile de relancer le minuteur pour elle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, dirty, valid, saving, blocked]);

  // En quittant l'écran : envoie la dernière modification valide (après l'envoi en cours).
  useEffect(
    () => () => {
      const { draft: last, valid: ok, saved: done } = latest.current;
      if (!ok || sameDraft(last, done)) return;
      const send = () => cvs.save(id, last).catch((error: unknown) => console.error("Enregistrement du CV en quittant échoué", error));
      void (inFlight.current ? inFlight.current.finally(send) : send());
    },
    [id],
  );

  // Fermeture de la fenêtre : on attend l'enregistrement avant de fermer.
  useEffect(
    () =>
      registerFlush(async () => {
        await inFlight.current?.catch(() => undefined);
        const { draft: last, valid: ok, saved: done } = latest.current;
        if (sameDraft(last, done)) return true;
        if (!ok) return false;
        try {
          await cvs.save(id, last);
          return true;
        } catch (error) {
          setFailure({ message: userMessage(error), draft: last });
          return false;
        }
      }),
    [id],
  );

  const status: SaveStatus =
    failure && blocked
      ? { kind: "error", message: failure.message }
      : dirty && !valid
        ? { kind: "invalid" }
        : dirty || saving
          ? { kind: "pending" }
          : { kind: "saved", at: savedAt };

  return {
    saved,
    status,
    /** Des modifications ne peuvent pas être enregistrées (invalides ou en échec). */
    unsafe: dirty && (!valid || blocked),
    retry: () => {
      if (latest.current.valid && !saving) void save(latest.current.draft);
    },
  };
}
