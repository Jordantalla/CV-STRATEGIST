import { KeyRound, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { userMessage } from "../../lib/errors";
import { apiKey, type SecretStatus } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";

type Load = { kind: "loading" } | { kind: "ready"; status: SecretStatus } | { kind: "error"; message: string };

/**
 * Clé d'API facultative, stockée dans le Gestionnaire d'identification
 * Windows (D-013). La clé n'est jamais réaffichée.
 */
export function ApiKeySettings() {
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
    <Section
      id="cle-api"
      title="Clé d'API (facultative)"
      description="L'application fonctionne sans IA. Si vous ajoutez une clé, elle est conservée dans le Gestionnaire d'identification Windows de cet ordinateur, jamais dans un fichier de l'application ni dans les journaux, et n'est plus jamais affichée."
    >
      <div className="flex max-w-xl flex-col gap-4">
        <div aria-live="polite">
          {load.kind === "loading" && <p className="text-ink-muted">Vérification…</p>}
          {load.kind === "error" && (
            <Notice tone="danger" variant="block">
              {load.message}
            </Notice>
          )}
          {load.kind === "ready" && (
            <p>
              {load.status.present
                ? `Une clé est enregistrée${load.status.hint ? ` (se termine par ${load.status.hint.slice(1)})` : ""}.`
                : "Aucune clé enregistrée."}
            </p>
          )}
        </div>

        <form onSubmit={(e) => void onSave(e)} className="flex flex-col gap-3">
          <TextField
            label={present ? "Remplacer la clé" : "Clé d'API"}
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            maxLength={512}
            className="[&_input]:font-mono"
          />
          <div>
            <Button
              type="submit"
              variant="primary"
              disabled={value.trim() === "" || load.kind !== "ready"}
              loading={busy && !confirmDelete}
              icon={<KeyRound aria-hidden="true" className="size-4" />}
            >
              Enregistrer la clé
            </Button>
          </div>
        </form>

        {present &&
          (confirmDelete ? (
            <div role="group" aria-label="Confirmer la suppression" className="flex flex-col gap-3 rounded-md border border-danger bg-danger-subtle p-3">
              <p>Supprimer la clé de cet ordinateur ? Les fonctions d'IA seront désactivées.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" onClick={() => void onDelete()} loading={busy}>
                  Supprimer la clé
                </Button>
                <Button onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Annuler
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button variant="danger-secondary" onClick={() => setConfirmDelete(true)} icon={<Trash2 aria-hidden="true" className="size-4" />}>
                Supprimer la clé…
              </Button>
            </div>
          ))}

        {message && (
          <Notice tone={message.error ? "danger" : "success"} role="status">
            {message.text}
          </Notice>
        )}
      </div>
    </Section>
  );
}
