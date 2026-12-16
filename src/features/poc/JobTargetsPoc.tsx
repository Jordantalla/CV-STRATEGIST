import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CONTRACT_TYPES, jobTargets, NativeUnavailableError, type JobTarget } from "../../lib/ipc";
import { userMessage } from "../../lib/errors";

const CONTRACT_LABELS: Record<(typeof CONTRACT_TYPES)[number], string> = {
  internship: "Stage",
  apprenticeship: "Alternance",
  permanent: "CDI",
  fixed_term: "CDD",
  temporary: "Intérim",
  freelance: "Indépendant",
  student_job: "Emploi étudiant",
};

async function loadList(): Promise<ListState> {
  try {
    return { kind: "ready", items: await jobTargets.list() };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    return { kind: "error", message: userMessage(error) };
  }
}

type ListState =
  | { kind: "loading" }
  | { kind: "ready"; items: JobTarget[] }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

/**
 * Panneau temporaire de la Phase 0 (P0.2) : prouve le CRUD SQLite via IPC.
 * L'écran définitif « Objectifs » sera conçu avec le design system (L1).
 */
export function JobTargetsPoc() {
  const [list, setList] = useState<ListState>({ kind: "loading" });
  const [title, setTitle] = useState("");
  const [contract, setContract] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const refresh = useCallback(async () => setList(await loadList()), []);

  useEffect(() => {
    let cancelled = false;
    void loadList().then((state) => {
      if (!cancelled) setList(state);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      await jobTargets.create({
        title,
        contractType: contract === "" ? null : (contract as (typeof CONTRACT_TYPES)[number]),
      });
      setTitle("");
      setContract("");
      await refresh();
    } catch (error) {
      setFormError(userMessage(error)); // la saisie est conservée
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(item: JobTarget) {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      await jobTargets.remove(item.id);
      await refresh();
    } catch (error) {
      setFormError(userMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="poc-db" className="border-t border-rule pt-4">
      <h2 id="poc-db" className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
        Stockage local (SQLite)
      </h2>

      {list.kind === "unavailable" ? (
        <p>Non disponible dans le navigateur : lancez l'application de bureau.</p>
      ) : (
        <>
          <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3" noValidate>
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
              Intitulé de l'objectif
              <input
                value={title}
                onChange={(e) => setTitle(e.currentTarget.value)}
                maxLength={120}
                required
                aria-invalid={formError !== null}
                aria-describedby={formError ? "poc-db-error" : undefined}
                className="rounded border border-rule bg-surface px-2 py-1.5 text-base"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Contrat <span className="sr-only">(facultatif)</span>
              <select
                value={contract}
                onChange={(e) => setContract(e.currentTarget.value)}
                className="rounded border border-rule bg-surface px-2 py-1.5 text-base"
              >
                <option value="">Non précisé</option>
                {CONTRACT_TYPES.map((c) => (
                  <option key={c} value={c}>{CONTRACT_LABELS[c]}</option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-accent px-3 py-1.5 font-semibold text-white disabled:opacity-60"
            >
              {busy ? "Enregistrement…" : "Ajouter"}
            </button>
          </form>

          {formError && (
            <p id="poc-db-error" role="alert" className="mt-2 text-danger">{formError}</p>
          )}

          <div aria-live="polite" className="mt-4">
            {list.kind === "loading" && <p>Chargement…</p>}
            {list.kind === "error" && <p className="text-danger">{list.message}</p>}
            {list.kind === "ready" && list.items.length === 0 && (
              <p className="text-ink-muted">Aucun objectif enregistré.</p>
            )}
            {list.kind === "ready" && list.items.length > 0 && (
              <ul className="divide-y divide-rule border-y border-rule">
                {list.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      {item.title}
                      {item.contractType && (
                        <span className="text-ink-muted"> — {CONTRACT_LABELS[item.contractType]}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onDelete(item)}
                      disabled={busy}
                      className="text-sm text-danger underline disabled:opacity-60"
                      aria-label={`Supprimer l'objectif ${item.title}`}
                    >
                      Supprimer
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
