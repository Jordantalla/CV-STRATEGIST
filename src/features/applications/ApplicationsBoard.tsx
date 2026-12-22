import { Pencil } from "lucide-react";
import { STATUS_LABEL } from "../../core/applications/applications";
import { APPLICATION_STATUSES, type Application, type ApplicationStatus } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { FollowUp } from "./FollowUp";

/**
 * Vue Kanban (§8, L25) : une colonne par statut. Chaque carte se déplace par
 * sa liste « Statut », au clavier comme à la souris ; aucun glisser-déposer.
 * Les colonnes passent à la ligne : jamais de défilement horizontal.
 */
export function ApplicationsBoard({
  items,
  day,
  locked,
  moving,
  onMove,
  onEdit,
}: {
  items: readonly Application[];
  day: string;
  /** Formulaire ouvert : les déplacements attendent sa fermeture. */
  locked: boolean;
  /** Carte en cours d'enregistrement. */
  moving: string | null;
  onMove: (a: Application, status: ApplicationStatus) => void;
  onEdit: (a: Application) => void;
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-4">
      {APPLICATION_STATUSES.map((status) => {
        const cards = items.filter((a) => a.status === status);
        const headingId = `colonne-${status}`;
        return (
          <section key={status} aria-labelledby={headingId} className="flex flex-col gap-2 rounded-md bg-sunken p-3">
            <h3 id={headingId} className="flex items-baseline justify-between gap-2 font-semibold text-ink">
              {STATUS_LABEL[status]}
              <span className="text-sm font-normal text-ink-muted">
                {cards.length} <span className="sr-only">candidature{cards.length > 1 ? "s" : ""}</span>
              </span>
            </h3>
            {cards.length === 0 ? (
              <p className="text-sm text-ink-muted">Aucune.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {cards.map((a) => (
                  <li key={a.id} data-card={a.id} className="flex flex-col gap-2 rounded-md border border-rule bg-surface p-3">
                    <p className="min-w-0 break-words">
                      <span className="font-semibold text-ink">{a.position}</span>
                      <span className="block text-sm text-ink-muted">{a.company}</span>
                    </p>
                    {a.followUpOn && (
                      <p className="text-sm">
                        Relance : <FollowUp a={a} day={day} />
                      </p>
                    )}
                    {a.nextAction && <p className="text-sm break-words text-ink-muted">{a.nextAction}</p>}
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="font-semibold text-ink">
                        Statut<span className="sr-only"> de {a.position} — {a.company}</span>
                      </span>
                      <select
                        data-focus={`statut-${a.id}`}
                        value={a.status}
                        disabled={locked || moving !== null}
                        aria-busy={moving === a.id || undefined}
                        onChange={(e) => onMove(a, e.currentTarget.value as ApplicationStatus)}
                        className="h-9 rounded border border-border-strong bg-surface px-2 text-ink disabled:opacity-60"
                      >
                        {APPLICATION_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!locked && (
                      <Button
                        variant="tertiary"
                        size="sm"
                        className="w-fit"
                        data-focus={`modifier-${a.id}`}
                        icon={<Pencil aria-hidden="true" className="size-4" />}
                        aria-label={`Modifier la candidature ${a.position} — ${a.company}`}
                        onClick={() => onEdit(a)}
                      >
                        Modifier
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
