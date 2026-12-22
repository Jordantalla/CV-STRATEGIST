import { dayLabel, followUpOf } from "../../core/applications/applications";
import type { Application } from "../../lib/ipc";

/** Date de relance : « dépassée » ou « Aujourd'hui » écrits en mots, la couleur ne fait que les doubler. */
export function FollowUp({ a, day }: { a: Application; day: string }) {
  if (a.followUpOn === null) return <span className="text-ink-muted">—</span>;
  const state = followUpOf(a, day);
  const date = dayLabel(a.followUpOn);
  if (state === "overdue") return <span className="font-semibold text-danger">{date}, dépassée</span>;
  if (state === "today") return <span className="font-semibold text-warning">Aujourd'hui</span>;
  return <span>{state === "none" ? `${date} (candidature close)` : date}</span>;
}
