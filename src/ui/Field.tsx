import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Notice } from "./Notice";

interface FieldProps {
  label: ReactNode;
  /** Aide permanente sous le libellé (format attendu, usage). */
  hint?: ReactNode | undefined;
  /** Message d'erreur : le champ est alors signalé invalide. */
  error?: string | null | undefined;
  /** Ajoute « (facultatif) » au libellé. Les champs sont obligatoires sauf mention. */
  optional?: boolean | undefined;
  className?: string | undefined;
}

interface Ids {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}

function useFieldIds(hint: unknown, error: string | null | undefined): Ids & { hintId: string; errorId: string } {
  const id = useId();
  const hintId = `${id}-aide`;
  const errorId = `${id}-erreur`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return { id, hintId, errorId, describedBy, invalid: Boolean(error) };
}

const CONTROL =
  "w-full rounded-md border bg-surface px-2.5 text-base text-ink transition-colors duration-150 " +
  "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-ink-muted";

const border = (invalid: boolean) => (invalid ? "border-danger" : "border-border-strong");

function Frame({
  label,
  hint,
  error,
  optional,
  className = "",
  ids,
  children,
}: FieldProps & { ids: ReturnType<typeof useFieldIds>; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={ids.id} className="text-sm font-semibold text-ink">
        {label}
        {optional && <span className="font-normal text-ink-muted"> (facultatif)</span>}
      </label>
      {hint && (
        <p id={ids.hintId} className="text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <Notice tone="danger" id={ids.errorId} role="alert">
          {error}
        </Notice>
      )}
    </div>
  );
}

type InputProps = FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "id">;

export function TextField({ label, hint, error, optional, className, ...input }: InputProps) {
  const ids = useFieldIds(hint, error);
  return (
    <Frame {...{ label, hint, error, optional, className, ids }}>
      <input
        id={ids.id}
        aria-describedby={ids.describedBy}
        aria-invalid={ids.invalid || undefined}
        className={`${CONTROL} h-9 ${border(ids.invalid)}`}
        {...input}
      />
    </Frame>
  );
}

type SelectProps = FieldProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, "id">;

export function SelectField({ label, hint, error, optional, className, children, ...select }: SelectProps) {
  const ids = useFieldIds(hint, error);
  return (
    <Frame {...{ label, hint, error, optional, className, ids }}>
      <select
        id={ids.id}
        aria-describedby={ids.describedBy}
        aria-invalid={ids.invalid || undefined}
        className={`${CONTROL} h-9 ${border(ids.invalid)}`}
        {...select}
      >
        {children}
      </select>
    </Frame>
  );
}

type TextAreaProps = FieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">;

export function TextAreaField({ label, hint, error, optional, className, ...area }: TextAreaProps) {
  const ids = useFieldIds(hint, error);
  return (
    <Frame {...{ label, hint, error, optional, className, ids }}>
      <textarea
        id={ids.id}
        aria-describedby={ids.describedBy}
        aria-invalid={ids.invalid || undefined}
        className={`${CONTROL} py-2 leading-relaxed ${border(ids.invalid)}`}
        {...area}
      />
    </Frame>
  );
}

/** Groupe de champs : `fieldset` et `legend`, aide et erreur reliées au groupe. */
function Group({
  legend,
  hint,
  error,
  optional,
  className = "",
  ids,
  children,
}: Omit<FieldProps, "label"> & { legend: ReactNode; ids: ReturnType<typeof useFieldIds>; children: ReactNode }) {
  return (
    <fieldset aria-describedby={ids.describedBy} className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <legend className="mb-1 text-sm font-semibold text-ink">
        {legend}
        {optional && <span className="font-normal text-ink-muted"> (facultatif)</span>}
      </legend>
      {hint && (
        <p id={ids.hintId} className="-mt-1 text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <Notice tone="danger" id={ids.errorId} role="alert">
          {error}
        </Notice>
      )}
    </fieldset>
  );
}

const MONTH_NAMES = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/**
 * Date partielle : mois facultatif et année. Un CV porte rarement le jour.
 * `name` est donné au champ de l'année, pour y placer le focus en cas d'erreur.
 */
export function MonthYearField({
  legend,
  hint,
  error,
  optional,
  className,
  name,
  value,
  onChange,
  disabled,
}: Omit<FieldProps, "label"> & {
  legend: string;
  name: string;
  value: { month: string; year: string };
  onChange: (value: { month: string; year: string }) => void;
  disabled?: boolean | undefined;
}) {
  const ids = useFieldIds(hint, error);
  const invalid = ids.invalid || undefined;
  return (
    <Group {...{ legend, hint, error, optional, className, ids }}>
      <div className="flex gap-2">
        <label className="flex flex-col gap-0.5 text-sm text-ink-muted">
          Mois
          <select
            value={value.month}
            disabled={disabled}
            aria-invalid={invalid}
            onChange={(e) => onChange({ ...value, month: e.currentTarget.value })}
            className={`${CONTROL} h-9 w-36 ${border(ids.invalid)}`}
          >
            <option value="">Non précisé</option>
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={String(i + 1).padStart(2, "0")}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-0.5 text-sm text-ink-muted">
          Année
          <input
            name={name}
            value={value.year}
            disabled={disabled}
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="AAAA"
            aria-invalid={invalid}
            onChange={(e) => onChange({ ...value, year: e.currentTarget.value })}
            className={`${CONTROL} h-9 w-24 tabular-nums ${border(ids.invalid)}`}
          />
        </label>
      </div>
    </Group>
  );
}

/** Choix exclusif parmi quelques options, toutes visibles (préférable à une liste pour 2 à 5 options). */
export function RadioGroup<T extends string>({
  legend,
  hint,
  error,
  optional,
  className,
  name,
  options,
  value,
  onChange,
}: Omit<FieldProps, "label"> & {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T | "";
  onChange: (value: T) => void;
}) {
  const ids = useFieldIds(hint, error);
  return (
    <Group {...{ legend, hint, error, optional, className, ids }}>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-8 items-center gap-2 text-ink">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              aria-invalid={ids.invalid || undefined}
              onChange={() => onChange(o.value)}
              className="size-4 accent-accent"
            />
            {o.label}
          </label>
        ))}
      </div>
    </Group>
  );
}

/** Case à cocher avec son libellé à droite ; aide facultative dessous. */
export function CheckboxField({
  label,
  hint,
  className = "",
  ...input
}: { label: ReactNode; hint?: ReactNode; className?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type">) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-0.5 ${className}`}>
      <label htmlFor={id} className="flex min-h-8 items-center gap-2 text-ink">
        <input id={id} type="checkbox" aria-describedby={hint ? `${id}-aide` : undefined} className="size-4 accent-accent" {...input} />
        {label}
      </label>
      {hint && (
        <p id={`${id}-aide`} className="pl-6 text-sm text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
