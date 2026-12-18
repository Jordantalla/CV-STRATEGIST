import { FileUp, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { hrefOf } from "../../app/routing";
import { userMessage } from "../../lib/errors";
import { demo, NativeUnavailableError, type DemoStatus } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";

type Load = { kind: "loading" } | { kind: "ready"; status: DemoStatus } | { kind: "unavailable" } | { kind: "error"; message: string };

const entries = (n: number) => (n > 1 ? `${n} entrées` : `${n} entrée`);

/**
 * Profil de démonstration (cahier des charges §15) : chargé depuis un fichier
 * JSON local, jamais embarqué dans l'application (D-005), puis modifiable
 * comme le reste du profil et retirable en une fois.
 */
export function DemoProfileSettings() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean; link?: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    demo
      .status()
      .then((status) => !cancelled && setLoad({ kind: "ready", status }))
      .catch(
        (error: unknown) =>
          !cancelled && setLoad(error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) }),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  async function onLoad() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await demo.load();
      if (result.outcome === "loaded") {
        setLoad({ kind: "ready", status: { items: result.items } });
        setMessage({ text: `Profil chargé : ${entries(result.items)}.`, error: false, link: true });
      }
    } catch (error) {
      setMessage({ text: userMessage(error), error: true });
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const removed = await demo.remove();
      setLoad({ kind: "ready", status: { items: 0 } });
      setMessage({ text: `Profil de démonstration retiré : ${entries(removed.items)} supprimée${removed.items > 1 ? "s" : ""}.`, error: false });
    } catch (error) {
      setMessage({ text: userMessage(error), error: true });
    } finally {
      setBusy(false);
      setConfirmRemove(false);
    }
  }

  const loaded = load.kind === "ready" && load.status.items > 0;

  return (
    <Section
      id="demonstration"
      title="Profil de démonstration"
      description="Charge un profil complet depuis un fichier JSON de votre ordinateur, pour essayer l'application ou repartir d'une base. Le fichier n'est jamais copié ni envoyé : seules ses données entrent dans votre profil, où vous les modifiez comme les autres."
    >
      <div className="flex max-w-[70ch] flex-col gap-3">
        <div aria-live="polite">
          {load.kind === "loading" && <p className="text-ink-muted">Vérification…</p>}
          {load.kind === "unavailable" && <Notice tone="info">Disponible dans l'application de bureau.</Notice>}
          {load.kind === "error" && <Notice tone="danger">{load.message}</Notice>}
          {load.kind === "ready" &&
            (loaded ? (
              <p>
                Profil de démonstration chargé : <strong>{entries(load.status.items)}</strong> encore présente{load.status.items > 1 ? "s" : ""}.
              </p>
            ) : (
              <p className="text-ink-muted">
                Aucun profil de démonstration chargé. Le chargement n'est possible que dans un profil vide : rien n'est mélangé ni
                écrasé.
              </p>
            ))}
        </div>
        {load.kind === "ready" && (
          <div className="flex flex-wrap gap-3">
            {loaded ? (
              <Button variant="danger-secondary" icon={<Trash2 aria-hidden="true" className="size-4" />} onClick={() => setConfirmRemove(true)}>
                Retirer le profil de démonstration
              </Button>
            ) : (
              <Button
                variant="secondary"
                icon={<FileUp aria-hidden="true" className="size-4" />}
                loading={busy}
                loadingLabel="Chargement…"
                onClick={() => void onLoad()}
              >
                Charger un profil depuis un fichier…
              </Button>
            )}
          </div>
        )}
        <div aria-live="polite">
          {message && (
            <Notice tone={message.error ? "danger" : "success"} role={message.error ? "alert" : "status"}>
              {message.text}
              {message.link && (
                <>
                  {" "}
                  <a href={hrefOf("profil/a-completer")} className="text-accent underline underline-offset-2">
                    Voir les informations à compléter
                  </a>
                </>
              )}
            </Notice>
          )}
        </div>
      </div>

      {confirmRemove && load.kind === "ready" && (
        <Dialog
          title="Retirer le profil de démonstration ?"
          onCancel={() => setConfirmRemove(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmRemove(false)} autoFocus>
                Annuler
              </Button>
              <Button variant="danger" onClick={() => void onRemove()} loading={busy} loadingLabel="Suppression…">
                Retirer
              </Button>
            </>
          }
        >
          Les {entries(load.status.items)} chargées depuis le fichier seront supprimées, même si vous les avez modifiées depuis,
          ainsi que l'identité et les notes « à compléter ». Ce que vous avez ajouté vous-même reste. Cette action est définitive.
        </Dialog>
      )}
    </Section>
  );
}
