import { CommandError, NativeUnavailableError } from "./ipc";

/** Libellé du champ et genre grammatical, pour accorder les messages. */
const FIELD_LABELS: Record<string, { label: string; feminine: boolean }> = {
  title: { label: "L'intitulé", feminine: false },
  sector: { label: "Le secteur", feminine: false },
  location: { label: "La localisation", feminine: true },
  description: { label: "La description", feminine: true },
  id: { label: "L'identifiant", feminine: false },
  docx: { label: "Le document Word généré", feminine: false },
  api_key: { label: "La clé d'API", feminine: true },
};

/** Messages des refus d'import : ce qui s'est passé et ce que l'on peut faire. */
const IMPORT_MESSAGES: Record<string, string> = {
  empty: "Le fichier est vide.",
  too_large: "Le fichier dépasse 10 Mo. Enregistrez une version plus légère (sans images) puis réessayez.",
  unsupported:
    "Ce type de fichier n'est pas pris en charge. Importez un PDF, un document Word (.docx) ou un fichier texte (.txt).",
  extension_mismatch:
    "L'extension du fichier ne correspond pas à son contenu. Par sécurité, il n'a pas été ouvert. Réenregistrez-le depuis le logiciel d'origine.",
  encrypted: "Ce document est protégé par un mot de passe. Enregistrez une copie sans protection, puis importez-la.",
  legacy_doc:
    "Les anciens documents Word (.doc) ne sont pas pris en charge. Ouvrez-le dans Word et enregistrez-le au format .docx.",
  malformed: "Le fichier est endommagé ou incomplet : il n'a pas pu être lu.",
  archive_too_large:
    "Ce document Word est anormalement volumineux une fois décompressé. Par sécurité, il n'a pas été ouvert.",
  unreadable: "Le fichier n'a pas pu être lu. Vérifiez qu'il n'est pas ouvert dans un autre logiciel, puis réessayez.",
};

export function importMessage(code: string): string {
  return IMPORT_MESSAGES[code] ?? (IMPORT_MESSAGES.malformed as string);
}

/** Traduit une erreur en message compréhensible et actionnable (jamais de détail technique). */
export function userMessage(error: unknown): string {
  if (error instanceof NativeUnavailableError) {
    return "Cette action n'est disponible que dans l'application de bureau.";
  }
  if (error instanceof CommandError) {
    const p = error.payload;
    switch (p.kind) {
      case "validation": {
        if (p.field === "import") return importMessage(p.code);
        const { label, feminine } = FIELD_LABELS[p.field] ?? { label: "Un champ", feminine: false };
        if (p.code === "required") return `${label} est obligatoire.`;
        if (p.code === "too_long") return `${label} est trop long${feminine ? "ue" : ""}.`;
        if (p.field === "api_key" && p.code === "format") {
          return "La clé d'API ne doit contenir ni espace ni retour à la ligne. Copiez-la à nouveau depuis le site du fournisseur.";
        }
        return `${label} n'est pas valide.`;
      }
      case "not_found":
        return "Cet élément n'existe plus. La liste a peut-être changé : actualisez-la.";
      case "storage":
        return "L'enregistrement a échoué. Vos données précédentes sont intactes ; réessayez.";
      case "secret_store":
        return "Le Gestionnaire d'identification Windows est inaccessible. Redémarrez l'application ; si le problème persiste, vérifiez que votre session Windows est ouverte normalement.";
      case "render":
        return "La mise en page du CV a échoué. Vos données sont intactes ; modifiez le contenu ou réessayez.";
    }
  }
  return "Une erreur inattendue est survenue. Réessayez ; si le problème persiste, redémarrez l'application.";
}
