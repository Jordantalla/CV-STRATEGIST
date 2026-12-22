import { forgetJourney } from "../journey/JourneyPage";
import { ArchiveRestore, FileJson, Save, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { userMessage } from "../../lib/errors";
import { CommandError, userData, type BackupInfo } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { CheckboxField, TextField } from "../../ui/Field";
import { Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";

/** Longueur minimale d'une phrase de passe (vérifiée aussi par Rust). */
const PASSPHRASE_MIN = 12;
/** Mot à saisir pour tout supprimer (vérifié aussi par Rust). */
const DELETE_WORD = "SUPPRIMER";

type Message = { text: string; tone: "success" | "info" | "danger" } | null;

const COUNT_LABELS: [keyof BackupInfo["counts"], string, string][] = [
  ["cvs", "CV", "CV"],
  ["versions", "version de CV", "versions de CV"],
  ["experiences", "expérience", "expériences"],
  ["education", "formation", "formations"],
  ["projects", "projet", "projets"],
  ["certifications", "certification", "certifications"],
  ["skills", "compétence", "compétences"],
  ["languages", "langue", "langues"],
  ["targets", "objectif", "objectifs"],
  ["offers", "offre", "offres"],
  ["applications", "candidature", "candidatures"],
];

/** « 2 CV, 3 expériences » ; les rubriques vides ne sont pas citées. */
function contentOf(counts: BackupInfo["counts"]): string {
  const parts = COUNT_LABELS.filter(([key]) => counts[key] > 0).map(([key, one, many]) => `${counts[key]} ${counts[key] > 1 ? many : one}`);
  return parts.length > 0 ? parts.join(", ") : "aucune entrée (profil vide ou identité seule)";
}

function backupDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "date inconnue" : date.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

function Status({ message }: { message: Message }) {
  return (
    <div role="status" className="empty:hidden">
      {message && (
        <Notice tone={message.tone} variant="block">
          {message.text}
        </Notice>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-lg font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

function BackupBlock() {
  const [encrypt, setEncrypt] = useState(false);
  const [pass, setPass] = useState("");
  const [repeat, setRepeat] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const passError = encrypt && [...pass].length < PASSPHRASE_MIN ? `Choisissez une phrase d'au moins ${PASSPHRASE_MIN} caractères.` : null;
  const repeatError = encrypt && !passError && pass !== repeat ? "Les deux phrases de passe sont différentes." : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setSubmitted(true);
    setMessage(null);
    if (passError || repeatError) return;
    setBusy(true);
    try {
      const result = await userData.backup(encrypt ? pass : null);
      if (!result.saved) {
        setMessage({ text: "Sauvegarde annulée : aucun fichier enregistré.", tone: "info" });
        return;
      }
      setPass("");
      setRepeat("");
      setSubmitted(false);
      setMessage({ text: `Sauvegarde ${encrypt ? "chiffrée " : ""}enregistrée : ${result.fileName ?? ""}`, tone: "success" });
    } catch (error) {
      setMessage({ text: userMessage(error), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block title="Sauvegarder">
      <p className="text-ink-muted">
        Un fichier contenant votre profil, vos objectifs, vos offres, vos CV et leurs versions. Conservez-le ailleurs que sur cet
        ordinateur, par exemple sur une clé USB.
      </p>
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-3">
        <CheckboxField
          label="Chiffrer la sauvegarde avec une phrase de passe"
          hint="Conseillé si le fichier quitte cet ordinateur. Sans chiffrement, toute personne qui a le fichier peut lire vos données."
          checked={encrypt}
          onChange={(e) => setEncrypt(e.currentTarget.checked)}
        />
        {encrypt && (
          <>
            <Notice tone="warning">Notez cette phrase de passe : si vous la perdez, la sauvegarde sera définitivement illisible.</Notice>
            <TextField
              label="Phrase de passe"
              hint={`${PASSPHRASE_MIN} caractères au moins ; plusieurs mots sont plus faciles à retenir.`}
              type="password"
              autoComplete="new-password"
              value={pass}
              onChange={(e) => setPass(e.currentTarget.value)}
              error={submitted ? passError : null}
            />
            <TextField
              label="Répéter la phrase de passe"
              type="password"
              autoComplete="new-password"
              value={repeat}
              onChange={(e) => setRepeat(e.currentTarget.value)}
              error={submitted ? repeatError : null}
            />
          </>
        )}
        <div>
          <Button type="submit" variant="primary" loading={busy} loadingLabel="Sauvegarde…" icon={<Save aria-hidden="true" className="size-4" />}>
            Enregistrer une sauvegarde…
          </Button>
        </div>
      </form>
      <Status message={message} />
    </Block>
  );
}

type Restore =
  | { kind: "idle" }
  | { kind: "locked"; fileName: string; error: string | null }
  | { kind: "ready"; fileName: string; info: BackupInfo };

function RestoreBlock({ onReplaced }: { onReplaced: () => void }) {
  const [state, setState] = useState<Restore>({ kind: "idle" });
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  // En quittant la page, la sauvegarde choisie est oubliée côté Rust.
  const pending = state.kind !== "idle";
  useEffect(() => {
    if (!pending) return;
    return () => void userData.cancelRestore().catch(() => console.warn("abandon de la restauration non confirmé"));
  }, [pending]);

  async function check(fileName: string, passphrase: string | null) {
    try {
      const info = await userData.checkBackup(passphrase);
      setPass("");
      setState({ kind: "ready", fileName, info });
    } catch (error) {
      if (error instanceof CommandError && error.payload.kind === "validation" && error.payload.code === "passphrase") {
        setState({ kind: "locked", fileName, error: userMessage(error) });
        return;
      }
      setPass("");
      setState({ kind: "idle" });
      setMessage({ text: userMessage(error), tone: "danger" });
    }
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage({ text: userMessage(error), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  const onPick = () =>
    run(async () => {
      const pick = await userData.pickBackup();
      if (pick.kind === "cancelled") return;
      if (pick.encrypted) setState({ kind: "locked", fileName: pick.fileName, error: null });
      else await check(pick.fileName, null);
    });

  const onRestore = () =>
    run(async () => {
      try {
        await userData.restore();
        setMessage({ text: "Données restaurées : votre profil et vos CV sont ceux de la sauvegarde.", tone: "success" });
        onReplaced();
      } catch {
        setMessage({ text: "La restauration a échoué. Vos données précédentes ont été conservées ; choisissez de nouveau la sauvegarde.", tone: "danger" });
      } finally {
        setState({ kind: "idle" });
      }
    });

  const cancel = () => {
    if (busy) return;
    setPass("");
    setState({ kind: "idle" });
    setMessage({ text: "Restauration annulée : vos données n'ont pas changé.", tone: "info" });
  };

  return (
    <Block title="Restaurer une sauvegarde">
      <p className="text-ink-muted">
        La sauvegarde remplace toutes les données actuelles. Elle est d'abord vérifiée, et rien n'est remplacé sans votre confirmation.
      </p>
      <div>
        <Button onClick={() => void onPick()} loading={busy && !pending} loadingLabel="Vérification…" icon={<ArchiveRestore aria-hidden="true" className="size-4" />}>
          Choisir une sauvegarde…
        </Button>
      </div>
      <Status message={message} />

      {state.kind === "locked" && (
        <Dialog
          title="Sauvegarde chiffrée"
          onCancel={cancel}
          actions={
            <>
              <Button onClick={cancel} disabled={busy}>
                Annuler
              </Button>
              <Button type="submit" form="dechiffrer" variant="primary" loading={busy} loadingLabel="Vérification…">
                Déchiffrer et vérifier
              </Button>
            </>
          }
        >
          <form
            id="dechiffrer"
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (pass !== "") void run(() => check(state.fileName, pass));
              else setState({ ...state, error: "Saisissez la phrase de passe de cette sauvegarde." });
            }}
          >
            <p className="break-words">{state.fileName}</p>
            <TextField
              label="Phrase de passe"
              type="password"
              autoComplete="off"
              autoFocus
              value={pass}
              onChange={(e) => setPass(e.currentTarget.value)}
              error={state.error}
            />
          </form>
        </Dialog>
      )}

      {state.kind === "ready" && (
        <Dialog
          title="Remplacer toutes vos données ?"
          onCancel={cancel}
          actions={
            <>
              <Button autoFocus onClick={cancel} disabled={busy}>
                Annuler
              </Button>
              <Button variant="danger" onClick={() => void onRestore()} loading={busy} loadingLabel="Restauration…">
                Remplacer mes données
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p>
              Sauvegarde vérifiée du <span className="font-semibold">{backupDate(state.info.createdAt)}</span> : {contentOf(state.info.counts)}.
            </p>
            <p>
              Le profil, les objectifs, les offres et les CV actuels seront effacés et remplacés. Cette action est irréversible : si vous voulez pouvoir revenir en
              arrière, annulez et enregistrez d'abord une sauvegarde.
            </p>
          </div>
        </Dialog>
      )}
    </Block>
  );
}

function ExportBlock() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  async function onExport() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await userData.exportJson();
      setMessage(
        result.saved
          ? { text: `Données exportées : ${result.fileName ?? ""}`, tone: "success" }
          : { text: "Export annulé : aucun fichier enregistré.", tone: "info" },
      );
    } catch (error) {
      setMessage({ text: userMessage(error), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block title="Exporter mes données">
      <p className="text-ink-muted">
        Toutes vos données dans un fichier JSON, lisible par d'autres outils. Il n'est pas chiffré et ne peut pas être restauré ici : pour cela,
        enregistrez une sauvegarde.
      </p>
      <div>
        <Button onClick={() => void onExport()} loading={busy} loadingLabel="Export…" icon={<FileJson aria-hidden="true" className="size-4" />}>
          Exporter en JSON…
        </Button>
      </div>
      <Status message={message} />
    </Block>
  );
}

function DeleteBlock({ onReplaced }: { onReplaced: () => void }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setWord("");
    setError(null);
  };

  async function onDelete(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (word.trim() !== DELETE_WORD) {
      setError(`Saisissez ${DELETE_WORD} en majuscules pour confirmer.`);
      return;
    }
    setBusy(true);
    try {
      const { apiKeyCleared } = await userData.deleteAll(word.trim());
      forgetJourney();
      setMessage(
        apiKeyCleared
          ? { text: "Toutes vos données ont été supprimées de l'application.", tone: "success" }
          : {
              text: "Vos données ont été supprimées. Le Gestionnaire d'identification Windows n'a pas répondu : une clé d'API enregistrée par une ancienne version pourrait y rester. Elle sera effacée au prochain démarrage.",
              tone: "danger",
            },
      );
      setOpen(false);
      setWord("");
      setError(null);
      onReplaced();
    } catch {
      setError("La suppression a échoué : vos données sont toujours là. Redémarrez l'application, puis réessayez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block title="Supprimer toutes mes données">
      <p className="text-ink-muted">
        Efface de cet ordinateur le profil, les objectifs, les offres, les CV, leurs versions. Les fichiers que vous avez enregistrés ailleurs (PDF,
        Word, sauvegardes, exports) ne sont pas touchés.
      </p>
      <div>
        <Button
          variant="danger-secondary"
          onClick={() => {
            setMessage(null);
            setOpen(true);
          }}
          icon={<Trash2 aria-hidden="true" className="size-4" />}
        >
          Supprimer toutes mes données…
        </Button>
      </div>
      <Status message={message} />
      {open && (
        <Dialog
          title="Supprimer toutes vos données ?"
          onCancel={close}
          actions={
            <>
              <Button onClick={close} disabled={busy}>
                Annuler
              </Button>
              <Button type="submit" form="tout-supprimer" variant="danger" loading={busy} loadingLabel="Suppression…">
                Tout supprimer
              </Button>
            </>
          }
        >
          <form id="tout-supprimer" noValidate onSubmit={(e) => void onDelete(e)} className="flex flex-col gap-3">
            <p>Cette action est irréversible. Sans sauvegarde, vos données ne pourront pas être récupérées.</p>
            <TextField
              label={`Pour confirmer, saisissez ${DELETE_WORD}`}
              autoComplete="off"
              spellCheck={false}
              autoFocus
              value={word}
              onChange={(e) => setWord(e.currentTarget.value)}
              error={error}
            />
          </form>
        </Dialog>
      )}
    </Block>
  );
}

/** Données de l'utilisateur : sauvegarde, restauration, export et suppression (L13, D-028). */
export function DataSettings({ onReplaced }: { onReplaced: () => void }) {
  return (
    <Section id="donnees" title="Vos données" description="Tout est enregistré sur cet ordinateur uniquement : vous seul pouvez en faire une copie, la déplacer ou l'effacer.">
      <div className="flex max-w-xl flex-col gap-6">
        <BackupBlock />
        <RestoreBlock onReplaced={onReplaced} />
        <ExportBlock />
        <DeleteBlock onReplaced={onReplaced} />
      </div>
    </Section>
  );
}
