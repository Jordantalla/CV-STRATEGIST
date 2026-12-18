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
