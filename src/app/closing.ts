import { getCurrentWindow } from "@tauri-apps/api/window";
import { app, NativeUnavailableError } from "../lib/ipc";
import { askBeforeClosing, hasBlocker } from "./useRoute";

/*
 * Fermeture de la fenêtre sans perte (L14, D-029) : la modification encore en
 * attente est enregistrée avant de fermer ; si elle ne peut pas l'être, ou si
 * un formulaire n'est pas enregistré, l'application demande confirmation.
 */

/** Au-delà, on demande à l'utilisateur plutôt que de le bloquer. */
const FLUSH_TIMEOUT_MS = 3000;

/** Enregistre ce qui est en attente ; `false` si ce n'est pas possible. */
type Flush = () => Promise<boolean>;
let flush: Flush | null = null;
let closing = false;

export function registerFlush(next: Flush): () => void {
  flush = next;
  return () => {
    if (flush === next) flush = null;
  };
}

async function requestClose() {
  if (closing) return;
  closing = true;
  try {
    const timeout = new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), FLUSH_TIMEOUT_MS));
    const flushed = flush ? await Promise.race([flush().catch(() => false), timeout]) : true;
    if (!flushed || hasBlocker()) askBeforeClosing(() => void app.close());
    else await app.close();
  } finally {
    closing = false;
  }
}

/** À appeler une fois au démarrage. Sans effet dans un navigateur. */
export async function watchWindowClose() {
  try {
    app.assertNative();
    await getCurrentWindow().onCloseRequested((event) => {
      event.preventDefault();
      void requestClose();
    });
  } catch (error) {
    if (!(error instanceof NativeUnavailableError)) console.error("Surveillance de la fermeture impossible", error);
  }
}
