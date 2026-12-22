import { useEffect, type ReactNode } from "react";
import { ApplicationsPage } from "../features/applications/ApplicationsPage";
import { CvEditorPage } from "../features/cv/CvEditorPage";
import { CvListPage } from "../features/cv/CvListPage";
import { CertificationsPage } from "../features/profile/CertificationsPage";
import { EducationPage } from "../features/profile/EducationPage";
import { ExperiencePage } from "../features/profile/ExperiencePage";
import { LanguagesPage } from "../features/profile/LanguagesPage";
import { MissingInfoPage } from "../features/profile/MissingInfoPage";
import { ProfilePage } from "../features/profile/ProfilePage";
import { ProjectsPage } from "../features/profile/ProjectsPage";
import { SkillsPage } from "../features/profile/SkillsPage";
import { ImportPage } from "../features/import/ImportPage";
import { OfferMatchPage } from "../features/offers/OfferMatchPage";
import { TargetedCvPage } from "../features/offers/TargetedCvPage";
import { OfferReviewPage } from "../features/offers/OfferReviewPage";
import { JourneyPage } from "../features/journey/JourneyPage";
import { OffersPage } from "../features/offers/OffersPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { TargetsPage } from "../features/targets/TargetsPage";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { PageHeader } from "../ui/Layout";
import { AppShell } from "./AppShell";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { DEFAULT_ROUTE, hrefOf, type RouteId } from "./routing";
import { cancelNavigation, confirmNavigation, replaceHash, usePendingNavigation, useRoute } from "./useRoute";

const PAGES: Record<RouteId, () => ReactNode> = {
  profil: () => <ProfilePage />,
  "profil/formations": () => <EducationPage />,
  "profil/experiences": () => <ExperiencePage />,
  "profil/competences": () => <SkillsPage />,
  "profil/certifications": () => <CertificationsPage />,
  "profil/projets": () => <ProjectsPage />,
  "profil/langues": () => <LanguagesPage />,
  "profil/a-completer": () => <MissingInfoPage />,
  objectifs: () => <TargetsPage />,
  importer: () => <ImportPage />,
  cv: () => <CvListPage />,
  offres: () => <OffersPage />,
  parcours: () => <JourneyPage />,
  candidatures: () => <ApplicationsPage />,
  accueil: () => <DashboardPage />,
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
            Revenir au tableau de bord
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
    if (route.kind === "default") replaceHash(hrefOf(DEFAULT_ROUTE));
  }, [route.kind]);

  const current: RouteId | null = route.kind === "page" ? route.id : route.kind === "default" ? DEFAULT_ROUTE : null;

  return (
    <AppShell current={route.kind === "applications" ? "candidatures/groupe" : route.kind === "cv" ? "cv/edition" : route.kind === "offer" || route.kind === "match" || route.kind === "targeted" ? "offres/detail" : current}>
      {/* `key` : chaque page repart d'un état neuf. */}
      {route.kind === "applications" ? <ApplicationsPage key={route.group} group={route.group} /> : route.kind === "cv" ? <CvEditorPage key={`${route.id}/${route.versionId ?? ""}`} id={route.id} versionId={route.versionId ?? null} /> : route.kind === "offer" ? <OfferReviewPage key={route.id} id={route.id} /> : route.kind === "match" ? <OfferMatchPage key={route.id} id={route.id} /> : route.kind === "targeted" ? <TargetedCvPage key={route.id} id={route.id} /> : current ? <PageView key={current} id={current} /> : <NotFound />}
      <LeaveDialog />
    </AppShell>
  );
}

/** Confirmation avant de quitter une page qui a des modifications non enregistrées. */
function LeaveDialog() {
  const pending = usePendingNavigation();
  if (pending === null) return null;
  const closing = pending.kind === "close";
  return (
    <Dialog
      title={closing ? "Fermer sans enregistrer ?" : "Quitter sans enregistrer ?"}
      onCancel={cancelNavigation}
      actions={
        <>
          <Button variant="primary" onClick={cancelNavigation} autoFocus>
            Rester sur la page
          </Button>
          <Button variant="danger-secondary" onClick={confirmNavigation}>
            {closing ? "Fermer sans enregistrer" : "Quitter sans enregistrer"}
          </Button>
        </>
      }
    >
      Vos modifications n'ont pas été enregistrées. {closing ? "Si vous fermez l'application" : "Si vous quittez cette page"}, elles seront perdues.
    </Dialog>
  );
}

function PageView({ id }: { id: RouteId }) {
  return <>{PAGES[id]()}</>;
}
