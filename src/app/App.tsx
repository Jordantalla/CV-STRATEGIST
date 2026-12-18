import { useEffect, type ReactNode } from "react";
import { ImportPage } from "../features/import/ImportPage";
import { PreviewPage } from "../features/preview/PreviewPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { TargetsPage } from "../features/targets/TargetsPage";
import { PageHeader } from "../ui/Layout";
import { AppShell } from "./AppShell";
import { DEFAULT_ROUTE, hrefOf, type RouteId } from "./routing";
import { useRoute } from "./useRoute";

const PAGES: Record<RouteId, () => ReactNode> = {
  objectifs: () => <TargetsPage />,
  importer: () => <ImportPage />,
  apercu: () => <PreviewPage />,
  parametres: () => <SettingsPage />,
};

function NotFound() {
  return (
    <PageHeader
      title="Page introuvable"
      description={
        <>
          Cette adresse ne correspond à aucune page.{" "}
          <a href={hrefOf(DEFAULT_ROUTE)} className="text-accent underline underline-offset-2">
            Revenir aux objectifs
          </a>
          .
        </>
      }
    />
  );
}

export function App() {
  const route = useRoute();

  // Adresse vide : afficher la page par défaut sans ajouter d'entrée à l'historique.
  useEffect(() => {
    if (route.kind === "default") window.history.replaceState(null, "", hrefOf(DEFAULT_ROUTE));
  }, [route.kind]);

  const current: RouteId | null = route.kind === "page" ? route.id : route.kind === "default" ? DEFAULT_ROUTE : null;

  return (
    <AppShell current={current}>
      {/* `key` : chaque page repart d'un état neuf. */}
      {current ? <PageView key={current} id={current} /> : <NotFound />}
    </AppShell>
  );
}

function PageView({ id }: { id: RouteId }) {
  return <>{PAGES[id]()}</>;
}
