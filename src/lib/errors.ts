import { CommandError, NativeUnavailableError } from "./ipc";

/** Libellé du champ et genre grammatical, pour accorder les messages. */
const FIELD_LABELS: Record<string, { label: string; feminine: boolean }> = {
  title: { label: "L'intitulé", feminine: false },
  sector: { label: "Le secteur", feminine: false },
  location: { label: "La localisation", feminine: true },
  description: { label: "La description", feminine: true },
  id: { label: "L'identifiant", feminine: false },
  docx: { label: "Le document Word généré", feminine: false },
};

/** Traduit une erreur en message compréhensible et actionnable (jamais de détail technique). */
export function userMessage(error: unknown): string {
  if (error instanceof NativeUnavailableError) {
    return "Cette action n'est disponible que dans l'application de bureau.";
  }
  if (error instanceof CommandError) {
    const p = error.payload;
    switch (p.kind) {
      case "validation": {
        const { label, feminine } = FIELD_LABELS[p.field] ?? { label: "Un champ", feminine: false };
        if (p.code === "required") return `${label} est obligatoire.`;
        if (p.code === "too_long") return `${label} est trop long${feminine ? "ue" : ""}.`;
        return `${label} n'est pas valide.`;
      }
      case "not_found":
        return "Cet élément n'existe plus. La liste a peut-être changé : actualisez-la.";
      case "storage":
        return "L'enregistrement a échoué. Vos données précédentes sont intactes ; réessayez.";
      case "render":
        return "La mise en page du CV a échoué. Vos données sont intactes ; modifiez le contenu ou réessayez.";
    }
  }
  return "Une erreur inattendue est survenue. Réessayez ; si le problème persiste, redémarrez l'application.";
}
