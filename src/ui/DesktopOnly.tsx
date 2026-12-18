import { Notice } from "./Notice";

/** État affiché quand l'interface tourne dans un navigateur, sans le processus natif. */
export function DesktopOnly() {
  return (
    <Notice tone="info" variant="block">
      Non disponible dans le navigateur : lancez l'application de bureau (<code>npm run tauri dev</code>).
    </Notice>
  );
}
