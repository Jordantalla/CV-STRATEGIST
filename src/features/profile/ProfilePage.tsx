import { CircleDot, Save } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { hrefOf } from "../../app/routing";
import { useLeaveGuard } from "../../app/useRoute";
import { LIMITS, missingEssentials, validateProfile, type FieldCode, type ProfileField } from "../../core/profile/validate";
import { fieldMessage, userMessage } from "../../lib/errors";
import { CommandError, CONTACT_KINDS, NativeUnavailableError, profile, type Profile, type ProfileInput } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { TextAreaField, TextField } from "../../ui/Field";
import { PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { ProfileTabs } from "./entries";

type Values = Record<ProfileField, string>;

const FIELDS = Object.keys(LIMITS) as ProfileField[];
const isContact = (f: ProfileField): f is (typeof CONTACT_KINDS)[number] => (CONTACT_KINDS as readonly string[]).includes(f);

function toValues(p: Profile): Values {
  return Object.fromEntries(
    FIELDS.map((f) => [f, (isContact(f) ? p.contacts[f] : p[f as Exclude<ProfileField, (typeof CONTACT_KINDS)[number]>]) ?? ""]),
  ) as Values;
}

function toInput(v: Values): ProfileInput {
  const text = (f: ProfileField) => (v[f].trim() === "" ? null : v[f]);
  return {
    firstName: text("firstName"),
    lastName: text("lastName"),
    headline: text("headline"),
    currentStatus: text("currentStatus"),
    field: text("field"),
    careerObjective: text("careerObjective"),
    careerSummary: text("careerSummary"),
    soughtPositionTypes: text("soughtPositionTypes"),
    mobility: text("mobility"),
    availability: text("availability"),
    contacts: Object.fromEntries(CONTACT_KINDS.map((k) => [k, text(k)])) as ProfileInput["contacts"],
  };
}

const sameValues = (a: Values, b: Values) => FIELDS.every((f) => a[f].trim() === b[f].trim());

const MISSING_TEXT = {
  name: "vos prénom et nom",
  contact: "un moyen de vous joindre (e-mail ou téléphone)",
  headline: "un intitulé professionnel",
} as const;

const savedTime = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" }).format(new Date(iso));

type Load = { kind: "loading" } | { kind: "ready" } | { kind: "unavailable" } | { kind: "error"; message: string };

/**
 * Page « Profil » : identité, coordonnées et présentation professionnelle
 * (cahier des charges §4.1 A et B). Rien n'est imposé ; ce qui manque pour
 * un CV est signalé. Enregistrement explicite, avec confirmation avant de
 * quitter la page si des modifications ne sont pas enregistrées.
 */
export function ProfilePage() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [saved, setSaved] = useState<Values | null>(null);
  const [values, setValues] = useState<Values | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [touched, setTouched] = useState<Partial<Record<ProfileField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<{ field: ProfileField; code: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let cancelled = false;
    profile
      .get()
      .then((p) => {
        if (cancelled) return;
        const v = toValues(p);
        setSaved(v);
        setValues(v);
        setUpdatedAt(p.updatedAt);
        setLoad({ kind: "ready" });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoad(error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dirty = values !== null && saved !== null && !sameValues(values, saved);
  useLeaveGuard(dirty);

  const clientErrors = values ? validateProfile(values) : {};

  /** Message affiché pour un champ : erreur locale (après saisie ou envoi), sinon refus du processus natif. */
  const errorOf = (field: ProfileField): string | null => {
    const code: FieldCode | undefined = clientErrors[field];
    if (code && (submitted || touched[field])) return fieldMessage(field, code);
    if (serverError?.field === field) return fieldMessage(field, serverError.code);
    return null;
  };

  const onSubmit = useCallback(
    async (event?: FormEvent) => {
      event?.preventDefault();
      if (!values || saving) return;
      setSubmitted(true);
      setResult(null);
      setServerError(null);
      const errors = validateProfile(values);
      const first = FIELDS.find((f) => errors[f]);
      if (first) {
        // Amener l'utilisateur au premier champ à corriger.
        formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
        setResult({ ok: false, text: "Le profil n'a pas été enregistré : corrigez les champs signalés." });
        return;
      }
      setSaving(true);
      try {
        const p = await profile.save(toInput(values));
        const v = toValues(p);
        setSaved(v);
        setValues(v); // valeurs normalisées (espaces retirés, https:// ajouté)
        setUpdatedAt(p.updatedAt);
        setTouched({});
        setSubmitted(false);
        setResult({ ok: true, text: "Profil enregistré." });
      } catch (error) {
        if (error instanceof CommandError && error.payload.kind === "validation" && (FIELDS as string[]).includes(error.payload.field)) {
          const field = error.payload.field as ProfileField;
          setServerError({ field, code: error.payload.code });
          formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
          setResult({ ok: false, text: "Le profil n'a pas été enregistré : corrigez le champ signalé." });
        } else {
          setResult({ ok: false, text: userMessage(error) }); // la saisie est conservée
        }
      } finally {
        setSaving(false);
      }
    },
    [values, saving],
  );

  // Ctrl+S enregistre, comme dans un traitement de texte.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void onSubmit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSubmit]);

  const header = (
    <PageHeader
      title="Profil"
      description="Les informations communes à tous vos CV. Rien n'est obligatoire : complétez à votre rythme, vous choisirez pour chaque CV ce qui y figure."
    />
  );
  const tabs = <ProfileTabs current="profil" />;

  if (load.kind !== "ready" || !values) {
    return (
      <>
        {header}
        {tabs}
        <div aria-live="polite">
          {load.kind === "loading" && <p className="text-ink-muted">Chargement du profil…</p>}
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

  const bind = (field: ProfileField) => ({
    name: field,
    value: values[field],
    maxLength: LIMITS[field],
    error: errorOf(field),
    onChange: (e: { currentTarget: { value: string } }) => {
      const value = e.currentTarget.value;
      setValues((v) => (v ? { ...v, [field]: value } : v));
      setResult(null);
      if (serverError?.field === field) setServerError(null);
    },
    onBlur: () => setTouched((t) => ({ ...t, [field]: true })),
  });

  const counter = (field: ProfileField) => `${[...values[field]].length} / ${LIMITS[field]} caractères`;
  const missing = missingEssentials(values);

  return (
    <>
      {header}
      {tabs}
      {missing.length > 0 && (
        <Notice tone="info" variant="block">
          À compléter pour un CV : {missing.map((m) => MISSING_TEXT[m]).join(", ")}.{" "}
          <a href={hrefOf("profil/a-completer")} className="text-accent underline underline-offset-2">
            Voir tout ce qui manque dans le profil
          </a>
        </Notice>
      )}

      <form ref={formRef} onSubmit={(e) => void onSubmit(e)} noValidate aria-label="Profil">
        <PageBody>
          <Section id="identite" title="Identité">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              <TextField label="Prénom" autoComplete="given-name" {...bind("firstName")} />
              <TextField label="Nom" autoComplete="family-name" {...bind("lastName")} />
            </div>
          </Section>

          <Section
            id="coordonnees"
            title="Coordonnées"
            description="Vous choisirez, pour chaque CV, celles qui y figurent. Une adresse postale complète n'est pas nécessaire : la ville suffit."
          >
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              <TextField label="Adresse e-mail" type="email" autoComplete="email" spellCheck={false} {...bind("email")} />
              <TextField label="Téléphone" type="tel" inputMode="tel" autoComplete="tel" hint="Avec l'indicatif pays si vous postulez à l'étranger" {...bind("phone")} />
              <TextField label="Ville" autoComplete="address-level2" {...bind("city")} />
              <TextField label="Pays" autoComplete="country-name" {...bind("country")} />
              <TextField label="LinkedIn" type="url" spellCheck={false} hint="Exemple : linkedin.com/in/votre-nom" {...bind("linkedin")} />
              <TextField label="GitHub" type="url" spellCheck={false} hint="Exemple : github.com/votre-nom" {...bind("github")} />
              <TextField label="Portfolio" type="url" spellCheck={false} {...bind("portfolio")} />
              <TextField label="Site personnel" type="url" spellCheck={false} {...bind("website")} />
            </div>
          </Section>

          <Section id="presentation" title="Présentation professionnelle">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              <TextField
                label="Intitulé professionnel"
                hint="Affiché sous votre nom. Exemple : Analyste GRC junior"
                className="sm:col-span-2"
                {...bind("headline")}
              />
              <TextField label="Situation actuelle" hint="Exemple : étudiante en Master 2" {...bind("currentStatus")} />
              <TextField label="Domaine d'activité" hint="Exemple : cybersécurité" {...bind("field")} />
              <TextField label="Type de poste recherché" hint="Exemple : stage, alternance" {...bind("soughtPositionTypes")} />
              <TextField label="Mobilité géographique" hint="Exemple : Île-de-France, télétravail" {...bind("mobility")} />
              <TextField label="Disponibilité" hint="Exemple : à partir de septembre 2026" className="sm:col-span-2" {...bind("availability")} />
              <TextAreaField
                label="Objectif professionnel"
                hint={`En quelques phrases : le poste et l'évolution visés. ${counter("careerObjective")}`}
                rows={3}
                className="sm:col-span-2"
                {...bind("careerObjective")}
              />
              <TextAreaField
                label="Résumé de carrière"
                hint={`Le texte d'accroche de vos CV, que vous pourrez adapter à chaque offre. ${counter("careerSummary")}`}
                rows={6}
                className="sm:col-span-2"
                {...bind("careerSummary")}
              />
            </div>
          </Section>
        </PageBody>

        {/* Barre d'enregistrement : toujours visible en bas de la zone de contenu. */}
        <div className="sticky bottom-0 -mx-8 mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule bg-paper px-8 py-3 xl:-mx-10 xl:px-10">
          <Button type="submit" variant="primary" loading={saving} loadingLabel="Enregistrement…" icon={<Save aria-hidden="true" className="size-4" />} aria-keyshortcuts="Control+S">
            Enregistrer le profil
          </Button>
          <div aria-live="polite" className="min-w-0 text-sm">
            {result ? (
              <Notice tone={result.ok ? "success" : "danger"} role={result.ok ? "status" : "alert"}>
                {result.text}
              </Notice>
            ) : dirty ? (
              <p className="flex items-center gap-1.5 text-warning">
                <CircleDot aria-hidden="true" className="size-4" />
                Modifications non enregistrées
              </p>
            ) : (
              <p className="text-ink-muted">{updatedAt ? `Dernier enregistrement : ${savedTime(updatedAt)}` : "Profil jamais enregistré"}</p>
            )}
          </div>
          <p className="ml-auto text-xs text-ink-muted">Raccourci : Ctrl+S</p>
        </div>
      </form>
    </>
  );
}
