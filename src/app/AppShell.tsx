import type { ReactNode } from "react";
import { NAV_FOOTER, NAV_GROUPS, NAV_HEAD, type NavItem } from "./navigation";
import { hrefOf } from "./routing";

function NavLink({ item, current }: { item: NavItem; current: string | null }) {
  // Une rubrique (« profil/formations ») garde son entrée de menu (« profil ») active.
  const exact = item.id === current;
  const active = exact || (current?.startsWith(`${item.id}/`) ?? false);
  const Icon = item.icon;
  return (
    <li>
      <a
        href={hrefOf(item.id)}
        aria-current={exact ? "page" : active ? "true" : undefined}
        className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 transition-colors duration-150 ${
          active ? "bg-accent-subtle font-semibold text-accent" : "text-ink hover:bg-paper"
        }`}
      >
        <Icon aria-hidden="true" className={`size-4 shrink-0 ${active ? "text-accent" : "text-ink-muted"}`} />
        {item.label}
      </a>
    </li>
  );
}

/**
 * Structure de l'application : lien d'évitement, menu latéral regroupé par
 * intention, zone de contenu défilante. Conçue pour 1366×768 et au-delà
 * (largeur minimale de la fenêtre : 1024 px).
 */
/** `current` : page affichée (« cv/edition » pour un CV ouvert, qui active « Mes CV »). */
export function AppShell({ current, children }: { current: string | null; children: ReactNode }) {
  return (
    <div className="grid h-full grid-cols-[13.5rem_minmax(0,1fr)]">
      <a
        href="#contenu"
        onClick={(e) => {
          // L'ancre « #contenu » changerait la page : on déplace seulement le focus.
          e.preventDefault();
          document.getElementById("contenu")?.focus();
        }}
        className="sr-only z-10 rounded-md bg-accent px-3 py-2 font-semibold text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Aller au contenu
      </a>

      <nav aria-label="Navigation principale" className="flex min-h-0 flex-col border-r border-rule bg-sunken">
        <p className="px-5 pt-5 pb-4 font-serif text-lg font-semibold text-ink">CV Strategist</p>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3">
          <ul className="flex flex-col gap-0.5">
            {NAV_HEAD.map((item) => (
              <NavLink key={item.id} item={item} current={current} />
            ))}
          </ul>
          {NAV_GROUPS.map((group) => {
            const id = `nav-${group.label.toLowerCase()}`;
            return (
              <div key={group.label} role="group" aria-labelledby={id}>
                <p id={id} className="px-2.5 pb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">
                  {group.label}
                </p>
                <ul className="flex flex-col gap-0.5">
                  {group.items.map((item) => (
                    <NavLink key={item.id} item={item} current={current} />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <ul className="flex flex-col gap-0.5 border-t border-rule px-3 py-3">
          {NAV_FOOTER.map((item) => (
            <NavLink key={item.id} item={item} current={current} />
          ))}
        </ul>
      </nav>

      <main id="contenu" tabIndex={-1} className="min-h-0 overflow-y-auto focus:outline-none">
        {/* `relative` : les textes masqués (sr-only) restent dans la zone qui défile, sinon la page a deux barres. */}
        <div className="relative flex max-w-[90rem] flex-col gap-6 px-8 py-7 xl:px-10">{children}</div>
      </main>
    </div>
  );
}
