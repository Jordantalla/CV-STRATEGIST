import { Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { hrefOf } from "../../app/routing";
import { entityLabel, profileGaps, RUBRIC_LABEL, RUBRIC_ROUTE, type ProfileData } from "../../core/profile/gaps";
import { userMessage } from "../../lib/errors";
import {
  certifications,
  education,
  experiences,
  languages,
  missingNotes,
  NativeUnavailableError,
  profile,
  projects,
  RUBRICS,
  skills,
  type MissingNote,
  type Rubric,
} from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { EmptyState, PageHeader } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { ProfileTabs } from "./entries";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; data: ProfileData; notes: MissingNote[] }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

/** Point à compléter, regroupé par entrée dans sa rubrique. */
interface Item {
  key: string;
  text: string;
  /** Note fournie avec le profil chargé : l'utilisateur la retire quand c'est fait. */
  noteId?: string;
}

interface Group {
  entity: string | null;
  items: Item[];
}

async function fetchAll(): Promise<{ data: ProfileData; notes: MissingNote[] }> {
  const [p, edu, exp, sk, cert, proj, lang, notes] = await Promise.all([
    profile.get(),
    education.list(),
    experiences.list(),
    skills.list(),
    certifications.list(),
    projects.list(),
    languages.list(),
    missingNotes.list(),
  ]);
  return {
    data: { profile: p, education: edu, experiences: exp, skills: sk, certifications: cert, projects: proj, languages: lang },
    notes,
  };
}

/** Points de chaque rubrique, dans l'ordre des onglets ; d'abord la rubrique entière, puis par entrée. */
function byRubric(data: ProfileData, notes: MissingNote[]): { rubric: Rubric; groups: Group[]; count: number }[] {
  const out: { rubric: Rubric; groups: Group[]; count: number }[] = [];
  const gaps = profileGaps(data);
  for (const rubric of RUBRICS) {
    const groups = new Map<string, Group>();
    const group = (id: string | null, entity: string | null) => {
      const key = id ?? "";
      let g = groups.get(key);
      if (!g) {
        g = { entity, items: [] };
        groups.set(key, g);
      }
      return g;
    };
    group(null, null); // la rubrique entière vient en tête
    for (const n of notes.filter((n) => n.rubric === rubric)) {
      const label = n.entityId ? entityLabel(data, rubric, n.entityId) : null;
      group(label ? n.entityId : null, label).items.push({ key: `note-${n.id}`, text: n.note, noteId: n.id });
    }
    gaps
      .filter((g) => g.rubric === rubric)
      .forEach((g, i) => group(g.entityId, g.entity).items.push({ key: `gap-${i}`, text: g.text }));
    const filled = [...groups.values()].filter((g) => g.items.length > 0);
    const count = filled.reduce((n, g) => n + g.items.length, 0);
    if (count > 0) out.push({ rubric, groups: filled, count });
  }
  return out;
}

const points = (n: number) => (n > 1 ? `${n} points` : `${n} point`);

/**
 * Rubrique « Informations à compléter » (cahier des charges §15.8) : ce qui
 * manque pour des CV précis, déduit des données ou noté au chargement du
 * profil de démonstration. Rien n'est obligatoire.
 */
export function MissingInfoPage() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Après « C'est fait », le focus va au point suivant (ou au titre de la page).
  const focusAfter = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { data, notes } = await fetchAll();
      setLoad({ kind: "ready", data, notes });
    } catch (error) {
      setLoad(error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchAll().then(
      ({ data, notes }) => !cancelled && setLoad({ kind: "ready", data, notes }),
      (error: unknown) =>
        !cancelled &&
        setLoad(error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) }),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!focusAfter.current) return;
    const target = document.querySelector<HTMLElement>(focusAfter.current);
    if (!target) return;
    target.focus();
    focusAfter.current = null;
  });

  async function done(noteId: string, next: string | null) {
    if (busy) return;
    setBusy(noteId);
    setNotice(null);
    try {
      await missingNotes.remove(noteId);
      focusAfter.current = next ? `[data-point="${next}"]` : "h1";
      await refresh();
      setNotice({ ok: true, text: "Point retiré de la liste." });
    } catch (error) {
      setNotice({ ok: false, text: userMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  const header = (
    <>
      <PageHeader
        title="Informations à compléter"
        description="Ce qui manque pour que vos CV soient précis et vérifiables. Rien n'est obligatoire et rien n'est inventé à votre place : complétez au fil de l'eau, dans la rubrique indiquée."
      />
      <ProfileTabs current="profil/a-completer" />
    </>
  );

  if (load.kind !== "ready") {
    return (
      <>
        {header}
        <div aria-live="polite">
          {load.kind === "loading" && <p className="text-ink-muted">Analyse du profil…</p>}
          {load.kind === "unavailable" && <DesktopOnly />}
          {load.kind === "error" && (
            <Notice tone="danger" variant="block">
              {load.message}
            </Notice>
          )}
        </div>
      </>
    );
  }

  const rubrics = byRubric(load.data, load.notes);
  const total = rubrics.reduce((n, r) => n + r.count, 0);
  const allItems = rubrics.flatMap((r) => r.groups.flatMap((g) => g.items));

  return (
    <>
      {header}
      <div className="flex flex-col gap-6">
        <div aria-live="polite" className="flex flex-col gap-2">
          {total > 0 && (
            <p>
              <strong>{points(total)}</strong> à compléter, dans {rubrics.length > 1 ? `${rubrics.length} rubriques` : "1 rubrique"}.
            </p>
          )}
          {notice && (
            <Notice tone={notice.ok ? "success" : "danger"} role={notice.ok ? "status" : "alert"}>
              {notice.text}
            </Notice>
          )}
        </div>

        {total === 0 && <EmptyState title="Rien à compléter pour le moment.">Votre profil contient l'essentiel pour des CV précis.</EmptyState>}

        {rubrics.map(({ rubric, groups, count }) => (
          <section key={rubric} aria-labelledby={`manque-${rubric}`} className="border-t border-rule pt-5 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 id={`manque-${rubric}`} className="font-serif text-xl font-semibold text-ink">
                {RUBRIC_LABEL[rubric]} <span className="font-sans text-base font-normal text-ink-muted">({points(count)})</span>
              </h2>
              <a href={hrefOf(RUBRIC_ROUTE[rubric])} className="text-accent underline underline-offset-2">
                Ouvrir la rubrique {RUBRIC_LABEL[rubric]}
              </a>
            </div>
            <div className="mt-3 flex max-w-[75ch] flex-col gap-4">
              {groups.map((g) => (
                <div key={g.entity ?? ""}>
                  {g.entity && <h3 className="font-semibold text-ink">{g.entity}</h3>}
                  <ul className="mt-1 flex flex-col gap-1" aria-label={g.entity ?? RUBRIC_LABEL[rubric]}>
                    {g.items.map((item) => {
                      const index = allItems.indexOf(item);
                      const others = [...allItems.slice(index + 1), ...allItems.slice(0, index).reverse()];
                      const next = others.find((i) => i.noteId) ?? null;
                      return (
                        <li key={item.key} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                          <span className="min-w-0 flex-1">
                            {item.noteId && <span className="text-ink-muted">Note : </span>}
                            {item.text}
                          </span>
                          {item.noteId && (
                            <Button
                              variant="tertiary"
                              data-point={item.key}
                              icon={<Check aria-hidden="true" className="size-4" />}
                              aria-label={`C'est fait : ${item.text}`}
                              loading={busy === item.noteId}
                              loadingLabel="Retrait…"
                              onClick={() => void done(item.noteId as string, next?.key ?? null)}
                            >
                              C'est fait
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
