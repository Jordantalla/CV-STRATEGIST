import { describe, expect, it } from "vitest";
import conditions from "../../../docs/CONDITIONS_UTILISATION.md?raw";
import { blocks } from "./About";

describe("conditions d'utilisation affichées", () => {
  it("titres, paragraphes et listes ; le titre du document est omis", () => {
    expect(blocks("# Titre\n\n## Objet\nTexte `code`.\n- un\n- deux\n\nFin.")).toEqual([
      { kind: "h", text: "Objet" },
      { kind: "p", text: "Texte code." },
      { kind: "ul", items: ["un", "deux"] },
      { kind: "p", text: "Fin." },
    ]);
  });

  it("le fichier publié se lit entièrement, sans balise Markdown restante", () => {
    const b = blocks(conditions);
    expect(b.filter((x) => x.kind === "h").map((x) => x.text)).toEqual(["Objet", "Vos données", "Votre responsabilité", "Limites", "Évolutions", "Contact"]);
    expect(JSON.stringify(b)).not.toMatch(/[`*#]/);
  });
});
