import { useEffect, useState } from "react";
import { getAppInfo, NativeUnavailableError, type AppInfo } from "../../lib/ipc";
import { JobTargetsPoc } from "./JobTargetsPoc";
import { CvRenderPoc } from "./CvRenderPoc";
import { ImportPoc } from "./ImportPoc";
import { ApiKeyPoc } from "./ApiKeyPoc";

type Status =
  | { kind: "loading" }
  | { kind: "ok"; info: AppInfo }
  | { kind: "browser" }
  | { kind: "error" };

/**
 * Écran temporaire de la Phase 0 : vérifie le canal IPC.
 * Il sera remplacé par la structure de l'application au lot L1.
 */
export function PocStatus() {
  const [status, setStatus] = useState<Status>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    getAppInfo()
      .then((info) => {
        if (!cancelled) setStatus({ kind: "ok", info });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof NativeUnavailableError) {
          setStatus({ kind: "browser" });
        } else {
          console.error("Vérification IPC échouée", error);
          setStatus({ kind: "error" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4 px-8 py-8">
      <h1 className="text-2xl font-semibold">CV Strategist</h1>
      <p className="text-ink-muted">Phase 0 — preuve technique</p>

      <section
        aria-live="polite"
        className="border-t border-rule pt-4"
      >
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
          Canal natif
        </h2>
        {status.kind === "loading" && <p>Vérification en cours…</p>}
        {status.kind === "ok" && (
          <p>
            <span className="font-semibold text-success">Connecté</span> —{" "}
            {status.info.name} {status.info.version}
          </p>
        )}
        {status.kind === "browser" && (
          <p>
            <span className="font-semibold">Non disponible</span> — l'interface tourne dans un
            navigateur. Lancez <code>npm run tauri dev</code> pour la version de bureau.
          </p>
        )}
        {status.kind === "error" && (
          <p>
            <span className="font-semibold text-danger">Échec</span> — le processus natif a
            répondu de façon inattendue. Redémarrez l'application ; si le problème persiste,
            consultez les journaux.
          </p>
        )}
      </section>

      <JobTargetsPoc />
      <CvRenderPoc />
      <ImportPoc />
      <ApiKeyPoc />
    </main>
  );
}
