import { GripVertical, Pencil } from "lucide-react";
import { useState, type DragEvent } from "react";
import { STATUS_LABEL } from "../../core/applications/applications";
import { APPLICATION_STATUSES, type Application, type ApplicationStatus } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { FollowUp } from "./FollowUp";

/**
 * Vue Kanban (§8, L25) : une colonne par statut. Chaque carte se déplace par
 * sa liste « Statut », au clavier comme à la souris, ou en la glissant dans
 * une autre colonne (L33) ; les deux mènent au même enregistrement.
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
  /** Carte glissée et colonne survolée. */
  const [dragged, setDragged] = useState<Application | null>(null);
  const [over, setOver] = useState<ApplicationStatus | null>(null);
  const canDrag = !locked && moving === null;
  const accepts = (status: ApplicationStatus) => dragged !== null && dragged.status !== status;
  const drop = (status: ApplicationStatus) => (e: DragEvent) => {
    e.preventDefault();
    if (dragged && accepts(status)) onMove(dragged, status);
    setDragged(null);
    setOver(null);
  };

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-4">
      {APPLICATION_STATUSES.map((status) => {
        const cards = items.filter((a) => a.status === status);
        const headingId = `colonne-${status}`;
        return (
          <section
            key={status}
            aria-labelledby={headingId}
            data-column={status}
            onDragOver={(e) => {
              if (!accepts(status)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (over !== status) setOver(status);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === status ? null : o));
            }}
            onDrop={drop(status)}
            className={`flex flex-col gap-2 rounded-md bg-sunken p-3 outline-offset-2 ${over === status ? "outline-2 outline-dashed outline-accent" : ""}`}
          >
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
                  <li
                    key={a.id}
                    data-card={a.id}
                    draggable={canDrag}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", a.id);
                      setDragged(a);
                    }}
                    onDragEnd={() => {
                      setDragged(null);
                      setOver(null);
                    }}
                    className={`flex flex-col gap-2 rounded-md border border-rule bg-surface p-3 ${canDrag ? "cursor-grab active:cursor-grabbing" : ""} ${dragged?.id === a.id ? "opacity-50" : ""}`}
                  >
                    <p className="flex min-w-0 gap-1 break-words">
                      {canDrag && <GripVertical aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />}
                      <span className="min-w-0">
                        <span className="font-semibold text-ink">{a.position}</span>
                        <span className="block text-sm text-ink-muted">{a.company}</span>
                      </span>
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
