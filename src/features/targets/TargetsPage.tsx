import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CONTRACT_TYPES, jobTargets, NativeUnavailableError, type JobTarget } from "../../lib/ipc";
import { userMessage } from "../../lib/errors";
import { Button } from "../../ui/Button";
import { SelectField, TextField } from "../../ui/Field";
import { EmptyState, PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { DesktopOnly } from "../../ui/DesktopOnly";

const CONTRACT_LABELS: Record<(typeof CONTRACT_TYPES)[number], string> = {
  internship: "Stage",
  apprenticeship: "Alternance",
  permanent: "CDI",
  fixed_term: "CDD",
  temporary: "Intérim",
  freelance: "Indépendant",
  student_job: "Emploi étudiant",
};

type ListState =
  | { kind: "loading" }
  | { kind: "ready"; items: JobTarget[] }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

async function loadList(): Promise<ListState> {
  try {
    return { kind: "ready", items: await jobTargets.list() };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    return { kind: "error", message: userMessage(error) };
  }
}

/** Page « Objectifs » : les postes visés, enregistrés dans la base locale. */
export function TargetsPage() {
  const [list, setList] = useState<ListState>({ kind: "loading" });
  const [title, setTitle] = useState("");
  const [contract, setContract] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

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
    setListError(null);
    try {
      await jobTargets.remove(item.id);
      await refresh();
    } catch (error) {
      setListError(userMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Objectifs"
        description="Les postes que vous visez. Chaque CV pourra ensuite être adapté à l'un d'eux."
      />
      {list.kind === "unavailable" ? (
        <DesktopOnly />
      ) : (
        <PageBody>
          <Section id="nouvel-objectif" title="Nouvel objectif">
            <form onSubmit={(e) => void onSubmit(e)} className="flex max-w-3xl flex-col gap-4" noValidate>
              <div className="flex flex-wrap items-start gap-3">
              <TextField
                label="Intitulé de l'objectif"
                hint="Par exemple : Analyste GRC junior"
                value={title}
                onChange={(e) => setTitle(e.currentTarget.value)}
                maxLength={120}
                required
                error={formError}
                className="min-w-64 flex-1"
              />
              <SelectField
                label="Contrat"
                optional
                hint="Type de contrat recherché"
                value={contract}
                onChange={(e) => setContract(e.currentTarget.value)}
                className="w-48"
              >
                <option value="">Non précisé</option>
                {CONTRACT_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {CONTRACT_LABELS[c]}
                  </option>
                ))}
              </SelectField>
              </div>
              <div>
                <Button type="submit" variant="primary" loading={busy} loadingLabel="Enregistrement…" icon={<Plus aria-hidden="true" className="size-4" />}>
                  Ajouter
                </Button>
              </div>
            </form>
          </Section>

          <Section id="objectifs-enregistres" title="Objectifs enregistrés">
            <div aria-live="polite">
              {list.kind === "loading" && <p className="text-ink-muted">Chargement…</p>}
              {list.kind === "error" && (
                <Notice tone="danger" variant="block">
                  {list.message}
                </Notice>
              )}
              {listError && (
                <Notice tone="danger" variant="block" role="alert" className="mb-3">
                  {listError}
                </Notice>
              )}
              {list.kind === "ready" && list.items.length === 0 && (
                <EmptyState title="Aucun objectif enregistré.">
                  Ajoutez le poste que vous visez : il servira à adapter vos CV.
                </EmptyState>
              )}
              {list.kind === "ready" && list.items.length > 0 && (
                <ul className="max-w-3xl divide-y divide-rule border-y border-rule">
                  {list.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span>
                        <span className="font-semibold">{item.title}</span>
                        {item.contractType && <span className="text-ink-muted"> — {CONTRACT_LABELS[item.contractType]}</span>}
                      </span>
                      <Button
                        variant="danger-tertiary"
                        size="sm"
                        onClick={() => void onDelete(item)}
                        disabled={busy}
                        aria-label={`Supprimer l'objectif ${item.title}`}
                        icon={<Trash2 aria-hidden="true" className="size-4" />}
                      >
                        Supprimer
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>
        </PageBody>
      )}
    </>
  );
}
