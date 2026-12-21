import { hrefOf } from "../../app/routing";
import type { AtsKeyword, AtsReport } from "../../lib/ipc";
import { SelectField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import type { OfferCheck } from "./useOfferCheck";

const LINK = "text-accent underline underline-offset-2";
const IMPORTANCE: Record<AtsKeyword["importance"], string> = {
  mandatory: "obligatoire",
  desired: "souhaité",
  complementary: "complémentaire",
  to_confirm: "importance à confirmer",
};
/** En dessous, un seul terme fait bouger la note de plus de vingt points. */
const FEW = 5;

/** Choix de l'offre à laquelle comparer le CV en cours. */
export function OfferPicker({ check }: { check: OfferCheck }) {
  return (
    <div className="flex flex-col gap-2">
      {check.offers.length > 0 ? (
        <SelectField label="Comparer à l'offre" value={check.selected} onChange={(e) => check.select(e.currentTarget.value)} className="max-w-md">
          <option value="">Aucune</option>
          {check.offers.map((o) => (
            <option key={o.id} value={o.id}>
              {o.company ? `${o.title} — ${o.company}` : o.title}
            </option>
          ))}
        </SelectField>
      ) : (
        !check.error && (
          <p className="text-sm text-ink-muted">
            Pour contrôler les mots-clés, il faut une offre dont les exigences sont vérifiées.{" "}
            <a href={hrefOf("offres")} className={LINK}>
              Ouvrir Offres
            </a>
          </p>
        )
      )}
      {check.loading && <p className="text-sm text-ink-muted">Lecture de l'offre…</p>}
      {check.error && (
        <Notice tone="danger" role="alert">
          {check.error}
        </Notice>
      )}
    </div>
  );
}

const GROUPS: { state: AtsKeyword["state"]; title: string; text: string }[] = [
  { state: "present", title: "Écrits sur ce CV sans preuve dans votre profil", text: "Justifiez-les dans votre profil, ou retirez-les du CV." },
  { state: "justified", title: "À ajouter : votre profil le prouve", text: "Affichez l'entrée citée, ou écrivez le terme dans le texte de ce CV, là où vous l'avez utilisé." },
  { state: "unproven", title: "À justifier d'abord", text: "Votre profil en parle sans preuve suffisante. Complétez-le avant de l'écrire sur un CV." },
  { state: "absent", title: "Manques réels", text: "Rien dans votre profil ne le montre. Ne l'ajoutez pas : cela se vérifie en entretien." },
];

/** Termes de l'offre : écrits, justifiables ou réellement absents (§7.2, D-037). */
export function KeywordReport({ keywords, offer }: { keywords: AtsReport["keywords"]; offer: NonNullable<AtsReport["offer"]> }) {
  if (!keywords) return <p className="text-sm text-ink-muted">L'offre « {offer.title} » ne contient aucun terme que l'application sait chercher dans un CV.</p>;
  const present = keywords.terms.filter((t) => t.state === "present");
  return (
    <div className="flex flex-col gap-3 text-sm">
      <h4 className="font-semibold">Mots-clés de l'offre « {offer.title} »</h4>
      {offer.stale && <Notice tone="warning">Le texte de l'offre a changé depuis la vérification de ses exigences.</Notice>}
      <p>
        {present.length} sur {keywords.terms.length} écrit{present.length > 1 ? "s" : ""} sur ce CV
        {present.length > 0 && ` : ${present.map((t) => t.term).join(", ")}`}.
        {keywords.reachable > keywords.score && ` Avec ceux que votre profil prouve, la couverture atteindrait ${keywords.reachable} / 100.`}
        {keywords.terms.length < FEW && " Peu de termes : cette note est peu significative."}
      </p>
      {GROUPS.map((g) => {
        const list = keywords.terms.filter((t) => t.state === g.state && t.reason !== "");
        return list.length === 0 ? null : (
          <div key={g.state} className="flex flex-col gap-1">
            <h5 className="font-semibold">
              {g.title} ({list.length})
            </h5>
            <p className="text-ink-muted">{g.text}</p>
            <ul aria-label={g.title} className="flex flex-col gap-2">
              {list.map((t) => (
                <li key={t.term} className="border-l-2 border-rule pl-3 break-words">
                  <p>
                    <strong>{t.term}</strong> <span className="text-ink-muted">({IMPORTANCE[t.importance]})</span>
                  </p>
                  <p className="text-ink-muted">
                    {t.reason}
                    {t.proofs.length > 0 && ` ${t.state === "justified" ? "Preuve" : "Voir"} : ${t.proofs.join(" ; ")}.`}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <details>
        <summary className="cursor-pointer text-accent">Comment cette note est calculée</summary>
        <p className="mt-2 text-ink-muted">
          Part des termes de l'offre écrits sur le CV : un terme obligatoire compte 3, souhaité ou à confirmer 2, complémentaire 1. Diplôme, durée d'expérience, qualités et missions
          ne sont pas des mots-clés : voyez la correspondance avec l'offre.
          {keywords.skipped.length > 0 && ` Non comparés : ${keywords.skipped.join(", ")}.`}
        </p>
      </details>
    </div>
  );
}
