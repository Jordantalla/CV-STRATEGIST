import { LIMITS, type ProfileField } from "../core/profile/validate";
import { CommandError, NativeUnavailableError } from "./ipc";

/** Libellé du champ et genre grammatical, pour accorder les messages. */
const FIELD_LABELS: Record<string, { label: string; feminine: boolean }> = {
  title: { label: "L'intitulé", feminine: false },
  sector: { label: "Le secteur", feminine: false },
  location: { label: "La localisation", feminine: true },
  description: { label: "La description", feminine: true },
  company: { label: "Le nom de l'entreprise", feminine: false },
  text: { label: "Le texte de l'offre", feminine: false },
  weights: { label: "Une pondération", feminine: true },
  requirements: { label: "Une exigence", feminine: true },
  targetId: { label: "L'objectif choisi", feminine: false },
  // Candidatures (L24)
  position: { label: "Le poste", feminine: false },
  offerUrl: { label: "Le lien de l'offre", feminine: false },
  appliedOn: { label: "La date de candidature", feminine: true },
  followUpOn: { label: "La date de relance", feminine: true },
  coverLetter: { label: "La lettre de motivation", feminine: true },
  nextAction: { label: "La prochaine action", feminine: true },
  offerId: { label: "L'offre liée", feminine: true },
  cvVersionId: { label: "La version de CV choisie", feminine: true },
  id: { label: "L'identifiant", feminine: false },
  docx: { label: "Le document Word généré", feminine: false },
  // Profil maître (L2)
  firstName: { label: "Le prénom", feminine: false },
  lastName: { label: "Le nom", feminine: false },
  headline: { label: "L'intitulé professionnel", feminine: false },
  currentStatus: { label: "La situation actuelle", feminine: true },
  field: { label: "Le domaine d'activité", feminine: false },
  careerObjective: { label: "L'objectif professionnel", feminine: false },
  careerSummary: { label: "Le résumé de carrière", feminine: false },
  soughtPositionTypes: { label: "Le type de poste recherché", feminine: false },
  mobility: { label: "La mobilité", feminine: true },
  availability: { label: "La disponibilité", feminine: true },
  email: { label: "L'adresse e-mail", feminine: true },
  phone: { label: "Le numéro de téléphone", feminine: false },
  city: { label: "La ville", feminine: true },
  country: { label: "Le pays", feminine: false },
  linkedin: { label: "Le lien LinkedIn", feminine: false },
  github: { label: "Le lien GitHub", feminine: false },
  portfolio: { label: "Le lien du portfolio", feminine: false },
  website: { label: "Le lien du site personnel", feminine: false },
  // Formations et expériences (L3)
  institution: { label: "L'établissement", feminine: false },
  degree: { label: "Le diplôme", feminine: false },
  specialty: { label: "La spécialité", feminine: true },
  status: { label: "Le statut", feminine: false },
  startDate: { label: "La date de début", feminine: true },
  endDate: { label: "La date de fin", feminine: true },
  kind: { label: "Le type d'expérience", feminine: false },
  organization: { label: "L'organisation", feminine: true },
  tools: { label: "La liste des outils", feminine: true },
  items: { label: "Un élément détaillé", feminine: false },
  // Compétences, certifications, projets, langues (L4)
  name: { label: "Le nom", feminine: false },
  category: { label: "La catégorie", feminine: true },
  declaredLevel: { label: "Le niveau déclaré", feminine: false },
  masteryStatus: { label: "Le statut de maîtrise", feminine: false },
  usageContext: { label: "Le contexte d'utilisation", feminine: false },
  evidence: { label: "Un justificatif", feminine: false },
  issuer: { label: "L'organisme", feminine: false },
  date: { label: "La date", feminine: true },
  duration: { label: "La durée", feminine: true },
  credentialId: { label: "Le numéro de certification", feminine: false },
  verificationUrl: { label: "Le lien de vérification", feminine: false },
  goal: { label: "L'objectif", feminine: false },
  context: { label: "Le contexte", feminine: false },
  technologies: { label: "La liste des technologies", feminine: true },
  contributions: { label: "La description de vos contributions", feminine: true },
  results: { label: "La description des résultats", feminine: true },
  repoUrl: { label: "Le lien du dépôt de code", feminine: false },
  demoUrl: { label: "Le lien de démonstration", feminine: false },
  certification: { label: "La certification", feminine: true },
};

const URL_FIELDS = new Set(["offerUrl", "linkedin", "github", "portfolio", "website", "verificationUrl", "repoUrl", "demoUrl"]);

/** Message d'un champ refusé : ce qui ne va pas et comment le corriger. */
export function fieldMessage(field: string, code: string, maxChars?: number): string {
  const { label, feminine } = FIELD_LABELS[field] ?? { label: "Un champ", feminine: false };
  const max = maxChars ?? (field in LIMITS ? LIMITS[field as ProfileField] : null);
  switch (code) {
    case "text_changed":
      return "Le texte de l'offre a changé entre-temps : rechargez la page pour l'analyser à nouveau.";
    case "required":
      if (field === "weights") return "Donnez un poids à au moins un critère.";
      if (field === "requirements") return "Une exigence est vide : écrivez son texte ou retirez-la.";
      if (field === "status") return "Indiquez le statut de la formation : obtenue, en cours ou interrompue.";
      if (field === "kind") return "Choisissez le type d'expérience.";
      if (field === "items") return "Un élément détaillé est vide : écrivez son texte ou retirez-le.";
      return `${label} est obligatoire.`;
    case "not_found":
      if (field === "offerId" || field === "cvVersionId") return `${label} n'existe plus. Choisissez-en une autre, ou aucune.`;
      return `${label} n'existe plus. Choisissez-en un autre, ou aucun.`;
    case "before_start":
      return "La date de fin précède la date de début. Vérifiez les deux dates.";
    case "current":
      return "Une expérience en cours n'a pas de date de fin : retirez la date de fin ou décochez « En cours ».";
    case "month_without_year":
      return `${label} a un mois sans année : indiquez l'année, ou retirez le mois.`;
    case "too_many":
      if (field === "requirements") return "Trop d'exigences : 200 au plus par offre, missions comprises.";
      if (field === "evidence") return "Trop de justificatifs : 20 au plus par compétence.";
      return "Trop d'éléments détaillés : 30 au plus par expérience.";
    case "duplicate":
      return "Ce nom est déjà utilisé dans cette rubrique : modifiez l'entrée existante plutôt que d'en créer une seconde.";
    case "invalid":
      if (field === "items")
        return "Un élément détaillé n'a pas pu être enregistré, sans doute modifié ailleurs entre-temps. Rechargez la page et réessayez.";
      if (field === "evidence")
        return "Un justificatif choisi n'existe plus (supprimé entre-temps). Rechargez la page et choisissez à nouveau.";
      break;
    case "too_long":
      return `${label} est trop long${feminine ? "ue" : ""}${max ? ` : ${max} caractères au plus` : ""}.`;
    case "format":
      if (field === "email") return "L'adresse e-mail n'a pas un format valide (exemple : prenom.nom@exemple.fr).";
      if (field === "phone")
        return "Le numéro de téléphone n'est pas valide : utilisez des chiffres, des espaces, des points ou des tirets, et « + » seulement au début.";
      if (URL_FIELDS.has(field)) return `${label} n'est pas une adresse web valide (exemple : https://exemple.fr).`;
      if (field === "appliedOn" || field === "followUpOn") return `${label} n'est pas valide : choisissez un jour du calendrier.`;
      if (field === "startDate" || field === "endDate" || field === "date") return `${label} n'est pas valide : l'année s'écrit avec 4 chiffres (exemple : 2023).`;
      break;
    case "open_failed":
      return "Le lien n'a pas pu être ouvert : aucun navigateur ne semble configuré. Copiez l'adresse et collez-la dans votre navigateur.";
    case "scheme":
      return `${label} doit être une adresse web commençant par https:// ou http://.`;
    case "domain":
      if (field === "linkedin") return "Le lien LinkedIn doit pointer vers linkedin.com (exemple : linkedin.com/in/votre-nom).";
      if (field === "github") return "Le lien GitHub doit pointer vers github.com (exemple : github.com/votre-nom).";
      break;
  }
  return `${label} n'est pas valide.`;
}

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

/** Messages des refus de chargement d'un profil de démonstration. */
const DEMO_SECTIONS: Record<string, string> = {
  profile: "l'identité",
  education: "les formations",
  experiences: "les expériences",
  certifications: "les certifications",
  projects: "les projets",
  skills: "les compétences",
  languages: "les langues",
  jobTargets: "les postes visés",
  notes: "les notes à compléter",
};

export function demoMessage(code: string): string {
  const section = DEMO_SECTIONS[code];
  if (section)
    return `Le fichier contient une entrée invalide dans ${section} (champ manquant, trop long ou mal formé). Rien n'a été chargé : corrigez le fichier, puis réessayez.`;
  switch (code) {
    case "not_empty":
      return "Votre profil contient déjà des informations : le profil de démonstration ne se charge que dans un profil vide, pour ne rien mélanger ni écraser.";
    case "version":
      return "Ce fichier a été prévu pour une autre version de CV Strategist. Rien n'a été chargé.";
    case "too_large":
      return "Le fichier dépasse 1 Mo : ce n'est sans doute pas un profil CV Strategist. Rien n'a été chargé.";
    case "too_many":
      return "Le fichier contient trop d'entrées (200 au plus). Rien n'a été chargé.";
    case "unknown_ref":
    case "duplicate_ref":
      return "Le fichier relie des entrées par des clés (« ref ») absentes ou en double. Rien n'a été chargé : corrigez le fichier, puis réessayez.";
    case "unreadable":
      return "Le fichier n'a pas pu être lu. Vérifiez qu'il n'est pas ouvert dans un autre logiciel, puis réessayez.";
    default:
      return "Ce fichier n'est pas un profil CV Strategist valide (JSON attendu, au format de seed/demo-profile.example.json). Rien n'a été chargé.";
  }
}

/** Refus d'enregistrement d'un CV (champs propres aux CV, voir src-tauri/src/db/cv.rs). */
const CV_FIELDS = new Set(["sections", "sectionTitle", "entries", "hiddenItems", "itemTexts", "contacts", "targetId"]);

export function cvMessage(field: string, code: string): string {
  const reload = "Le CV n'a pas été enregistré : rechargez la page pour repartir de l'état enregistré.";
  if (field === "sectionTitle")
    return code === "required"
      ? "Le titre d'une rubrique est vide : donnez-lui un titre, ou décochez la rubrique."
      : "Le titre d'une rubrique est trop long : 80 caractères au plus.";
  if (field === "targetId") return "L'objectif choisi n'existe plus. Choisissez-en un autre, ou aucun.";
  if (field === "entries") {
    if (code === "unknown_source") return `Une entrée choisie n'existe plus dans le profil (supprimée entre-temps). ${reload}`;
    if (code === "too_many") return "Trop d'entrées dans une rubrique : 60 au plus (80 pour les compétences et les langues).";
    if (code === "duplicate") return "Une même entrée figure deux fois sur le CV : retirez-la de l'une des rubriques.";
  }
  if (field === "itemTexts" && code === "required") return "Un texte propre à ce CV est vide : écrivez-le, ou revenez au texte du profil.";
  if (field === "itemTexts" && code === "too_long") return "Un texte propre à ce CV est trop long : 500 caractères au plus par élément.";
  if ((field === "hiddenItems" || field === "itemTexts") && code === "unknown_item") return `Un élément détaillé a été modifié dans le profil entre-temps. ${reload}`;
  return `La structure du CV est incohérente. ${reload}`;
}

/** Refus d'écriture ou de relecture d'un fichier exporté. */
export function exportMessage(code: string): string {
  if (code === "locked")
    return "Le fichier n'a pas pu être enregistré : il est peut-être ouvert dans un autre programme (Word, lecteur PDF), ou le dossier est protégé. Fermez-le ou choisissez un autre nom, puis réessayez.";
  if (code === "too_large") return "Le fichier exporté est trop volumineux pour être relu.";
  return "Le fichier n'a pas pu être enregistré. Réessayez, éventuellement dans un autre dossier.";
}

/** Le fichier exporté a été déplacé, renommé ou supprimé depuis l'export. */
export const EXPORT_GONE = "Le fichier exporté a été déplacé, renommé ou supprimé depuis. Exportez de nouveau le CV.";

export function importMessage(code: string): string {
  return IMPORT_MESSAGES[code] ?? (IMPORT_MESSAGES.malformed as string);
}

const IMPORT_SECTION: Record<string, string> = {
  experiences: "une expérience",
  education: "une formation",
  certifications: "une certification",
  projects: "un projet",
  skills: "une compétence",
  languages: "une langue",
};

/** Enregistrement d'un import refusé (L11) : rien n'a été enregistré. */
export function importEntryMessage(code: string): string {
  if (code === "too_many") return "Trop d'éléments à importer en une fois (300 au plus). Décochez-en une partie, puis importez le reste ensuite.";
  const what = IMPORT_SECTION[code];
  return what
    ? `L'import n'a pas été enregistré : ${what} contient une valeur refusée (champ obligatoire vide, texte trop long ou date non valide). Corrigez-la ou décochez-la, puis réessayez. Rien n'a été modifié dans votre profil.`
    : "L'import n'a pas été enregistré. Rien n'a été modifié dans votre profil ; vérifiez les éléments puis réessayez.";
}

/** Traduit une erreur en message compréhensible et actionnable (jamais de détail technique). */
function backupMessage(code: string): string {
  switch (code) {
    case "passphrase":
      return "Phrase de passe incorrecte. Vérifiez les majuscules et les espaces, puis réessayez.";
    case "passphrase_short":
      return "La phrase de passe est trop courte : 12 caractères au moins.";
    case "passphrase_long":
      return "La phrase de passe est trop longue : 1 024 caractères au plus.";
    case "too_new":
      return "Cette sauvegarde vient d'une version plus récente de CV Strategist. Mettez l'application à jour, puis réessayez.";
    case "damaged":
      return "Cette sauvegarde est endommagée ou a été modifiée : elle ne peut pas être restaurée. Vos données actuelles sont intactes ; essayez une autre sauvegarde.";
    case "too_large":
      return "Ce fichier est trop volumineux pour être une sauvegarde de CV Strategist.";
    case "unreadable":
      return "Ce fichier n'a pas pu être lu. Vérifiez qu'il existe toujours et qu'il n'est pas ouvert ailleurs.";
    default:
      return "Ce fichier n'est pas une sauvegarde de CV Strategist.";
  }
}

export function userMessage(error: unknown): string {
  if (error instanceof NativeUnavailableError) {
    return "Cette action n'est disponible que dans l'application de bureau.";
  }
  if (error instanceof CommandError) {
    const p = error.payload;
    switch (p.kind) {
      case "validation": {
        if (p.field === "import") return importMessage(p.code);
        if (p.field === "demoFile") return demoMessage(p.code);
        if (p.field === "export") return exportMessage(p.code);
        if (p.field === "backup") return backupMessage(p.code);
        if (p.field === "importEntry") return importEntryMessage(p.code);
        if (CV_FIELDS.has(p.field)) return cvMessage(p.field, p.code);
        return fieldMessage(p.field, p.code);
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
