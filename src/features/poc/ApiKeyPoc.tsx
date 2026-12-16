import { useEffect, useState, type FormEvent } from "react";
import { userMessage } from "../../lib/errors";
import { apiKey, type SecretStatus } from "../../lib/ipc";

type Load = { kind: "loading" } | { kind: "ready"; status: SecretStatus } | { kind: "error"; message: string };

/**
 * Panneau temporaire de la Phase 0 (P0.7) : clé d'API stockée dans le
 * Gestionnaire d'identification Windows. La clé n'est jamais réaffichée.
 */
export function ApiKeyPoc() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiKey
      .status()
      .then((status) => !cancelled && setLoad({ kind: "ready", status }))
      .catch((error: unknown) => !cancelled && setLoad({ kind: "error", message: userMessage(error) }));
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const status = await apiKey.save(value);
      setValue(""); // la clé ne reste pas dans l'interface
      setLoad({ kind: "ready", status });
      setMessage({ text: "Clé enregistrée dans le Gestionnaire d'identification Windows.", error: false });
    } catch (error) {
      setMessage({ text: userMessage(error), error: true });
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const existed = await apiKey.remove();
      setLoad({ kind: "ready", status: { present: false, hint: null } });
      setMessage({ text: existed ? "Clé supprimée." : "Aucune clé n'était enregistrée.", error: false });
    } catch (error) {
      setMessage({ text: userMessage(error), error: true });
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const present = load.kind === "ready" && load.status.present;

  return (
    <section aria-labelledby="api-key-title" className="mt-10 border-t border-rule pt-6">
      <h2 id="api-key-title" className="text-lg font-semibold">
        Clé d'API (P0.7)
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-muted">
        Facultative : l'application fonctionne sans IA. La clé est conservée dans le Gestionnaire d'identification
        Windows de cet ordinateur, jamais dans un fichier de l'application ni dans les journaux. Elle n'est plus
        jamais affichée après l'enregistrement.
      </p>

      <p className="mt-3 text-sm" aria-live="polite">
        {load.kind === "loading" && "Vérification…"}
        {load.kind === "error" && <span className="text-danger">{load.message}</span>}
        {load.kind === "ready" &&
          (load.status.present
            ? `Une clé est enregistrée${load.status.hint ? ` (se termine par ${load.status.hint.slice(1)})` : ""}.`
            : "Aucune clé enregistrée.")}
      </p>

      <form onSubmit={(e) => void onSave(e)} className="mt-3 flex max-w-xl flex-wrap items-end gap-2">
        <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm">
          {present ? "Remplacer la clé" : "Clé d'API"}
          <input
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            maxLength={512}
            className="rounded border border-rule bg-surface px-2 py-1.5 font-mono"
          />
        </label>
        <button
          type="submit"
          disabled={busy || value.trim() === "" || load.kind !== "ready"}
          className="rounded bg-accent px-3 py-1.5 font-semibold text-white disabled:opacity-60"
        >
          Enregistrer la clé
        </button>
      </form>

      {present &&
        (confirmDelete ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Confirmer la suppression">
            <span>Supprimer la clé de cet ordinateur ? Les fonctions d'IA seront désactivées.</span>
            <button
              type="button"
              onClick={() => void onDelete()}
              disabled={busy}
              className="rounded bg-danger px-3 py-1.5 font-semibold text-white disabled:opacity-60"
            >
              Supprimer la clé
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="rounded border border-rule px-3 py-1.5">
              Annuler
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-3 rounded border border-danger px-3 py-1.5 text-sm font-semibold text-danger"
          >
            Supprimer la clé…
          </button>
        ))}

      {message && (
        <p role="status" className={`mt-2 text-sm ${message.error ? "text-danger" : "text-success"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
