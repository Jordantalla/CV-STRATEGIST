import type { CvRenderData, CvEntry } from "../../lib/ipc";

/**
 * Données FICTIVES pour la preuve technique (aucune donnée personnelle réelle).
 * `extraEntries` permet de provoquer un débordement de page.
 */
export function sampleCv(summary: string, extraEntries: number, maxPages: number): CvRenderData {
  const base: CvEntry[] = [
    {
      title: "Stagiaire analyste risques",
      org: "Société fictive A",
      place: "Lyon",
      period: "février 2025 – juillet 2025",
      bullets: [
        "Participation à une analyse de risques selon la méthode EBIOS Risk Manager.",
        "Mise à jour du registre des risques et suivi des plans de traitement.",
      ],
    },
    {
      title: "Technicien support",
      org: "Société fictive B",
      place: "Villeurbanne",
      period: "2023 – 2024",
      bullets: ["Traitement des demandes d'assistance de niveau 1 et 2."],
    },
  ];
  const extra: CvEntry[] = Array.from({ length: extraEntries }, (_, i) => ({
    title: `Expérience supplémentaire ${i + 1}`,
    org: "Organisation fictive",
    place: null,
    period: "2020 – 2021",
    bullets: [
      "Description d'une mission sur une ligne de longueur moyenne, pour tester la pagination.",
      "Seconde ligne de description permettant de remplir la page plus rapidement.",
    ],
  }));
  return {
    lang: "fr",
    person: {
      name: "Camille Exemple",
      headline: "Analyste GRC junior",
      contacts: ["Lyon, France", "camille@example.org", "linkedin.com/in/exemple"],
    },
    layout: { fontSize: 10.5, marginMm: 18, accent: "#1f4e79", maxPages },
    sections: [
      { kind: "text", title: "Profil", text: summary },
      { kind: "entries", title: "Expérience professionnelle", entries: [...base, ...extra] },
      {
        kind: "entries",
        title: "Formation",
        entries: [
          {
            title: "Master Management des systèmes d'information",
            org: "Établissement fictif",
            place: null,
            period: "2023 – 2025",
            bullets: [],
          },
        ],
      },
      { kind: "list", title: "Compétences", items: ["Gestion des risques (ISO 27005)", "EBIOS Risk Manager", "Python"] },
    ],
  };
}
