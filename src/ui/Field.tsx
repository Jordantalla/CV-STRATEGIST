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
      <legend className="mb-1 max-w-full text-sm font-semibold wrap-anywhere text-ink">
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

/**
 * Choix exclusif parmi quelques options, toutes visibles (préférable à une liste pour 2 à 5 options).
 * `layout="stack"` : une option par ligne, avec une description sous le libellé
 * (nom accessible = libellé ; description reliée par aria-describedby).
 */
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
  layout = "inline",
}: Omit<FieldProps, "label"> & {
  legend: string;
  name: string;
  options: readonly { value: T; label: string; description?: ReactNode }[];
  value: T | "";
  onChange: (value: T) => void;
  layout?: "inline" | "stack";
}) {
  const ids = useFieldIds(hint, error);
  const radio = (o: (typeof options)[number], extra: Record<string, string | undefined> = {}) => (
    <input
      type="radio"
      name={name}
      value={o.value}
      checked={value === o.value}
      aria-invalid={ids.invalid || undefined}
      onChange={() => onChange(o.value)}
      className={`size-4 shrink-0 accent-accent ${layout === "stack" ? "mt-1" : ""}`}
      {...extra}
    />
  );
  return (
    <Group {...{ legend, hint, error, optional, className, ids }}>
      {layout === "stack" ? (
        <div className="flex flex-col divide-y divide-rule border-y border-rule">
          {options.map((o) => {
            const labelId = `${ids.id}-${o.value}`;
            return (
              <label key={o.value} className="flex cursor-pointer gap-3 px-2 py-2.5 has-checked:bg-accent-subtle">
                {radio(o, { "aria-labelledby": labelId, "aria-describedby": o.description ? `${labelId}-desc` : undefined })}
                <span className="flex flex-col gap-0.5">
                  <span id={labelId} className="font-semibold text-ink">
                    {o.label}
                  </span>
                  {o.description && (
                    <span id={`${labelId}-desc`} className="text-sm text-ink-muted">
                      {o.description}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {options.map((o) => (
            <label key={o.value} className="flex min-h-8 items-center gap-2 text-ink">
              {radio(o)}
              {o.label}
            </label>
          ))}
        </div>
      )}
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
