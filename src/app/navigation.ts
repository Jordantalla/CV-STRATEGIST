import { Briefcase, FileUp, Files, LayoutDashboard, ListChecks, Send, Settings, Target, UserRound, type LucideIcon } from "lucide-react";
import type { RouteId } from "./routing";

export interface NavItem {
  id: RouteId;
  label: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Menu regroupé par intention (PROPOSITION_TECHNIQUE.md §13.2). Seules les
 * pages qui fonctionnent y figurent : chaque lot ajoute les siennes.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Préparer",
    items: [
      { id: "profil", label: "Profil", icon: UserRound },
      { id: "objectifs", label: "Objectifs", icon: Target },
      { id: "importer", label: "Importer un CV", icon: FileUp },
    ],
  },
  {
    label: "Produire",
    items: [
      { id: "cv", label: "Mes CV", icon: Files },
    ],
  },
  {
    label: "Postuler",
    items: [
      { id: "parcours", label: "Parcours guidé", icon: ListChecks },
      { id: "offres", label: "Offres", icon: Briefcase },
      { id: "candidatures", label: "Candidatures", icon: Send },
    ],
  },
];

/** Entrée en tête de menu, hors des groupes : la page d'accueil. */
export const NAV_HEAD: NavItem[] = [{ id: "accueil", label: "Tableau de bord", icon: LayoutDashboard }];

/** Entrées en pied de menu. */
export const NAV_FOOTER: NavItem[] = [{ id: "parametres", label: "Paramètres", icon: Settings }];
