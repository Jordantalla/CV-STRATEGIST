/**
 * Nom proposé pour un fichier exporté (L10, D-025) : « Prénom Nom - Titre du CV »,
 * suivi du nom de la version affichée. Rust le nettoie ensuite (caractères
 * interdits par Windows, longueur) : ce n'est qu'une proposition.
 */
export function exportStem(name: string, cvTitle: string, versionLabel?: string | null): string {
  const parts = [name.trim(), cvTitle.trim()].filter(Boolean);
  // « Camille Exemple - Camille Exemple » n'apporte rien.
  const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  const stem = unique.join(" - ") || "CV";
  const label = versionLabel?.trim();
  return label ? `${stem} (${label})` : stem;
}
