import conditions from "../../../docs/CONDITIONS_UTILISATION.md?raw";

/** Mention d'auteur et de licence (D-039). */
export const COPYRIGHT = "© 2026 Jordantalla. Tous droits réservés.";

type Block = { kind: "h"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** Lit le sous-ensemble de Markdown des conditions : titres `##`, paragraphes, listes `-`. Le premier titre est omis. */
export function blocks(markdown: string): Block[] {
  const out: Block[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim().replace(/`([^`]*)`/g, "$1");
    if (line === "" || line.startsWith("# ")) continue;
    if (line.startsWith("## ")) out.push({ kind: "h", text: line.slice(3) });
    else if (line.startsWith("- ")) {
      const last = out.at(-1);
      if (last?.kind === "ul") last.items.push(line.slice(2));
      else out.push({ kind: "ul", items: [line.slice(2)] });
    } else out.push({ kind: "p", text: line });
  }
  return out;
}

/** Conditions d'utilisation, affichées depuis le même fichier que celui publié dans `docs/`. */
export function Conditions() {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-accent">Conditions d'utilisation</summary>
      <div className="mt-3 flex max-w-prose flex-col gap-2">
        {blocks(conditions).map((b, i) =>
          b.kind === "h" ? (
            <h3 key={i} className="mt-2 font-semibold text-ink">
              {b.text}
            </h3>
          ) : b.kind === "p" ? (
            <p key={i}>{b.text}</p>
          ) : (
            <ul key={i} className="list-disc pl-5">
              {b.items.map((item, k) => (
                <li key={k}>{item}</li>
              ))}
            </ul>
          ),
        )}
      </div>
    </details>
  );
}
