import { useEffect, useState } from "react";
import { getAppInfo, NativeUnavailableError, type AppInfo } from "../../lib/ipc";
import { PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { Conditions, COPYRIGHT } from "./About";
import { DataSettings } from "./DataSettings";
import { DemoProfileSettings } from "./DemoProfileSettings";

type Status = { kind: "loading" } | { kind: "ok"; info: AppInfo } | { kind: "browser" } | { kind: "error" };

/** État du canal entre l'interface et le processus natif. */
function NativeStatus() {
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
    <dl aria-live="polite" className="grid max-w-xl grid-cols-[10rem_1fr] gap-x-4 gap-y-2">
      <dt className="text-ink-muted">Version</dt>
      <dd>{status.kind === "ok" ? `${status.info.name} ${status.info.version}` : "—"}</dd>
      <dt className="text-ink-muted">Canal natif</dt>
      <dd>
        {status.kind === "loading" && "Vérification en cours…"}
        {status.kind === "ok" && <Notice tone="success">Connecté</Notice>}
        {status.kind === "browser" && (
          <Notice tone="info">
            Non disponible : l'interface tourne dans un navigateur. Lancez <code>npm run tauri dev</code> pour la version de
            bureau.
          </Notice>
        )}
        {status.kind === "error" && (
          <Notice tone="danger">
            Échec : le processus natif a répondu de façon inattendue. Redémarrez l'application ; si le problème persiste,
            consultez les journaux.
          </Notice>
        )}
      </dd>
      <dt className="text-ink-muted">Données</dt>
      <dd>Enregistrées sur cet ordinateur uniquement.</dd>
      <dt className="text-ink-muted">Licence</dt>
      <dd>
        {COPYRIGHT} Utilisation gratuite ; copie, modification et redistribution du logiciel soumises à l'accord de l'auteur. Les CV que vous produisez vous
        appartiennent. Composants tiers : voir LICENCES-TIERS.txt dans le dossier d'installation.
      </dd>
    </dl>
  );
}

/** Page « Paramètres » : données de l'utilisateur, profil de démonstration, informations sur l'application. */
export function SettingsPage() {
  // Après une restauration ou une suppression, les panneaux relisent leur état.
  const [revision, setRevision] = useState(0);
  return (
    <>
      <PageHeader title="Paramètres" />
      <PageBody>
        <DataSettings onReplaced={() => setRevision((n) => n + 1)} />
        <DemoProfileSettings key={`demo-${revision}`} />
        <Section id="a-propos" title="À propos">
          <div className="flex flex-col gap-4">
            <NativeStatus />
            <Conditions />
          </div>
        </Section>
      </PageBody>
    </>
  );
}
