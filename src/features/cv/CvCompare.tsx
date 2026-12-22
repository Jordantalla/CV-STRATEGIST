import { ArrowRightLeft, Minus, Pencil, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { changeCount, compareCv, type Change, type CvSide, type SectionDiff } from "../../core/cv/compare";
import { versionDate } from "../../core/cv/versions";
import { userMessage } from "../../lib/errors";
import { cvVersions, type CvVersion, type CvVersionSummary } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { SelectField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";

/** Valeur du choix « CV en cours ». */
const CURRENT = "";

const WORD: Record<Change["change"], string> = { added: "Ajouté", removed: "Retiré", changed: "Modifié", moved: "Déplacé" };
const ICON: Record<Change["change"], ReactNode> = {
  added: <Plus aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />,
  removed: <Minus aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />,
  changed: <Pencil aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />,
  moved: <ArrowRightLeft aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />,
};
const STATUS: Record<SectionDiff["status"], string> = { added: "rubrique ajoutée", removed: "rubrique retirée", changed: "modifiée" };
/** Au-delà, avant et après s'affichent en blocs plutôt que sur une ligne. */
const LONG = 80;

/** Une différence : un mot (Ajouté, Retiré…) puis le contenu ; la couleur ne fait que doubler le mot. */
function ChangeItem({ c }: { c: Change }) {
  const long = (c.before?.length ?? 0) > LONG || (c.after?.length ?? 0) > LONG;
  return (
    <li className="flex gap-2">
      {ICON[c.change]}
      <div className="min-w-0 flex-1 break-words">
        {c.change === "moved" ? (
          <p>{c.label}.</p>
        ) : (
          <p>
            <strong>{WORD[c.change]} :</strong>{" "}
            {c.change === "removed" ? <del>{c.label}</del> : c.change === "added" ? <ins className="no-underline">{c.label}</ins> : c.label}
            {c.before !== undefined && !long && (
              <>
                {" "}
                — avant : <del>{c.before}</del>, après : <ins className="no-underline">{c.after}</ins>
              </>
            )}
          </p>
        )}
        {c.before !== undefined && long && (
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            <div>
              <p className="text-ink-muted">Avant</p>
              <del className="block whitespace-pre-wrap no-underline">{c.before}</del>
            </div>
            <div>
              <p className="text-ink-muted">Après</p>
              <ins className="block whitespace-pre-wrap no-underline">{c.after}</ins>
            </div>
          </div>
        )}
        {c.details && (
          <ul className="mt-1 flex flex-col gap-1 border-l-2 border-rule pl-3">
            {c.details.map((d, i) => (
              <ChangeItem key={i} c={d} />
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function Group({ title, changes }: { title: string; changes: Change[] }) {
  if (changes.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h4 className="font-semibold">{title}</h4>
      <ul className="flex flex-col gap-1">
        {changes.map((c, i) => (
          <ChangeItem key={i} c={c} />
        ))}
      </ul>
    </div>
  );
}

/** `pair` : les deux états chargés (« avant|après ») ; un autre choix est en cours de chargement. */
type Loaded = { pair: string } & ({ kind: "ready"; a: CvSide; b: CvSide } | { kind: "error"; message: string });

/**
 * Comparer deux versions d'un CV, ou une version et le CV en cours (L22,
 * D-038). « Avant » est la plus ancienne des deux par défaut.
 */
export function CvCompare({
  versions,
  first,
  current,
  onClose,
}: {
  versions: CvVersionSummary[];
  /** Version choisie avec « Comparer ». */
  first: string;
  /** CV en cours, tel qu'il s'affiche ; `null` s'il ne peut pas être rendu. */
  current: CvSide | null;
  onClose: () => void;
}) {
  const [before, setBefore] = useState(first);
  const [after, setAfter] = useState(() => (current ? CURRENT : (versions.find((v) => v.createdAt > (versions.find((x) => x.id === first)?.createdAt ?? ""))?.id ?? CURRENT)));
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const pair = `${before}|${after}`;
  const cache = useRef(new Map<string, CvVersion>());
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  useEffect(() => {
    let cancelled = false;
    const side = async (id: string): Promise<CvSide | null> => {
      if (id === CURRENT) return current;
      const known = cache.current.get(id) ?? (await cvVersions.get(id));
      cache.current.set(id, known);
      return { state: known.state, render: known.render };
    };
    Promise.all([side(before), side(after)])
      .then(([a, b]) => {
        if (cancelled) return;
        setLoaded(a && b ? { pair: `${before}|${after}`, kind: "ready", a, b } : { pair: `${before}|${after}`, kind: "error", message: "Le CV en cours ne peut pas être affiché : renseignez votre nom dans Identité." });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoaded({ pair: `${before}|${after}`, kind: "error", message: userMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [before, after, current]);

  const versionName = (id: string) => `la version « ${versions.find((v) => v.id === id)?.label ?? ""} »`;
  const name = (id: string) => (id === CURRENT ? "le CV en cours" : versionName(id));
  const options = (
    <>
      {current && <option value={CURRENT}>CV en cours (tel qu'affiché)</option>}
      {versions.map((v) => (
        <option key={v.id} value={v.id}>
          {v.label} — {versionDate(v.createdAt)}
        </option>
      ))}
    </>
  );
  const diff = loaded?.pair === pair && loaded.kind === "ready" && before !== after ? compareCv(loaded.a, loaded.b) : null;
  const count = diff ? changeCount(diff) : 0;

  return (
    <section aria-labelledby="cv-comparer-titre" className="flex flex-col gap-3 border-t border-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="cv-comparer-titre" ref={heading} tabIndex={-1} className="text-lg font-semibold text-ink">
          Comparer
        </h3>
        <Button size="sm" variant="tertiary" icon={<X aria-hidden="true" className="size-4" />} onClick={onClose}>
          Fermer la comparaison
        </Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <SelectField label="Avant" value={before} onChange={(e) => setBefore(e.currentTarget.value)} className="min-w-0 flex-1 basis-56">
          {options}
        </SelectField>
        <SelectField label="Après" value={after} onChange={(e) => setAfter(e.currentTarget.value)} className="min-w-0 flex-1 basis-56">
          {options}
        </SelectField>
      </div>

      <div aria-live="polite" className="flex flex-col gap-3 text-sm">
        {before === after ? (
          <p className="text-ink-muted">Choisissez deux états différents à comparer.</p>
        ) : loaded?.pair !== pair ? (
          <p className="text-ink-muted">Chargement…</p>
        ) : loaded.kind === "error" ? (
          <Notice tone="danger" variant="block">
            {loaded.message}
          </Notice>
        ) : diff?.same ? (
          <p className="font-semibold">Aucune différence visible entre {name(before)} et {name(after)}.</p>
        ) : (
          diff && (
            <>
              <p className="font-semibold">
                {count} différence{count > 1 ? "s" : ""} {before === CURRENT ? "du CV en cours" : `de ${versionName(before)}`} {after === CURRENT ? "au CV en cours" : `à ${versionName(after)}`}.
              </p>
              <Group title="En-tête" changes={diff.identity} />
              <Group title="Mise en page" changes={diff.layout} />
              {diff.order && (
                <div className="flex flex-col gap-1">
                  <h4 className="font-semibold">Ordre des rubriques</h4>
                  <p className="flex gap-2">
                    {ICON.moved}
                    <span className="break-words">
                      Avant : {diff.order.before.join(", ")}. Après : {diff.order.after.join(", ")}.
                    </span>
                  </p>
                </div>
              )}
              {diff.sections.map((s) => (
                <div key={s.kind} className="flex flex-col gap-1">
                  <h4 className="flex gap-2 font-semibold break-words">
                    {s.status !== "changed" && (s.status === "added" ? ICON.added : ICON.removed)}
                    <span className="min-w-0">
                      {s.title} <span className="font-normal text-ink-muted">({STATUS[s.status]})</span>
                    </span>
                  </h4>
                  {s.changes.length > 0 && (
                    <ul className="flex flex-col gap-1">
                      {s.changes.map((c, i) => (
                        <ChangeItem key={i} c={c} />
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </>
          )
        )}
      </div>
    </section>
  );
}
