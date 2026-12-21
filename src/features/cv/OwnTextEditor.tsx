import { Pencil, RotateCcw } from "lucide-react";
import { useRef } from "react";
import { isStale, startFrom } from "../../core/cv/ownTexts";
import type { OwnText } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { TextAreaField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";

/**
 * Texte propre à un CV (L19) : remplace celui du profil sur ce CV seulement.
 * Le texte du profil reste visible, et l'on peut toujours y revenir.
 */
export function OwnTextEditor({
  label,
  profileText,
  own,
  maxLength,
  multiline = false,
  showProfileText = true,
  onChange,
}: {
  /** Nom de ce qui est modifié : « Intitulé », « Présentation », ou le texte d'une mission. */
  label: string;
  profileText: string | null;
  own: OwnText | null;
  maxLength: number;
  multiline?: boolean;
  /** Affiche le texte du profil quand il n'est pas remplacé (inutile s'il est déjà visible à côté). */
  showProfileText?: boolean;
  /** `typing` : frappe dans le champ, à regrouper dans l'historique. */
  onChange: (own: OwnText | null, typing: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const focus = (selector: string) => window.setTimeout(() => root.current?.querySelector<HTMLElement>(selector)?.focus(), 0);

  if (own === null)
    return (
      <div ref={root} className="flex flex-col items-start gap-1">
        {showProfileText && profileText && <p className="line-clamp-3 max-w-[70ch] break-words text-ink-muted">{profileText}</p>}
        <Button
          size="sm"
          variant="tertiary"
          data-own="start"
          aria-label={`${profileText ? "Adapter pour ce CV" : "Écrire pour ce CV"} : ${label}`}
          icon={<Pencil aria-hidden="true" className="size-4" />}
          onClick={() => {
            onChange(startFrom(profileText), false);
            focus("input, textarea");
          }}
        >
          {profileText ? "Adapter pour ce CV" : "Écrire pour ce CV"}
        </Button>
      </div>
    );

  const stale = isStale(own, profileText);
  const field = {
    label: multiline ? `${label.length > 60 ? `${label.slice(0, 59)}…` : label} — texte de ce CV` : `${label} — texte de ce CV`,
    value: own.text,
    maxLength,
    required: true,
    error: own.text.trim() === "" ? "Écrivez un texte, ou revenez à celui du profil." : null,
  };
  return (
    <div ref={root} className="flex flex-col items-start gap-2 border-l-2 border-accent pl-3">
      {multiline ? (
        <TextAreaField {...field} className="w-full" rows={own.text.length > 300 ? 8 : 3} onChange={(e) => onChange({ ...own, text: e.currentTarget.value }, true)} />
      ) : (
        <TextField {...field} className="w-full" onChange={(e) => onChange({ ...own, text: e.currentTarget.value }, true)} />
      )}
      <p className="max-w-[70ch] text-sm break-words text-ink-muted">
        {profileText ? <>Dans votre profil : « {profileText} »</> : "Rien dans votre profil à cet endroit."}
      </p>
      {stale && (
        <Notice tone="warning">
          Votre profil a changé depuis que vous avez écrit ce texte.{own.base ? ` Il disait : « ${own.base} »` : " Il ne contenait rien ici."}
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        {stale && (
          <Button
            size="sm"
            aria-label={`Garder mon texte : ${label}`}
            onClick={() => {
              onChange({ ...own, base: profileText ?? "" }, false);
              focus("input, textarea");
            }}
          >
            Garder mon texte
          </Button>
        )}
        <Button
          size="sm"
          variant="tertiary"
          aria-label={`Revenir au texte du profil : ${label}`}
          icon={<RotateCcw aria-hidden="true" className="size-4" />}
          onClick={() => {
            onChange(null, false);
            focus("[data-own='start']");
          }}
        >
          Revenir au texte du profil
        </Button>
      </div>
    </div>
  );
}
