/**
 * Dépendances livrées avec l'application et leurs licences.
 * Produit `docs/LICENCES_TIERS.md` (liste) et `src-tauri/resources/LICENCES-TIERS.txt`
 * (textes complets, installés avec l'application). Échoue si une licence n'est
 * pas admise (D-007). Usage : `npm run licences`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ALLOWED = new Set(["MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "0BSD", "ISC", "OFL-1.1", "Zlib", "Unicode-3.0", "CC0-1.0", "Unlicense", "BSL-1.0"]);

/**
 * MPL-2.0, imposées par Tauri (D-029) : utilisées sans modification, code source
 * publié à l'adresse indiquée dans la liste. Toute autre MPL-2.0 reste refusée.
 */
const MPL_FROM_TAURI = new Set(["cssparser", "cssparser-macros", "dtoa-short", "option-ext", "selectors"]);

/** Une expression SPDX est admise si une de ses alternatives (OR) ne contient que des licences admises (AND). */
function allowed(expression) {
  const text = expression.replaceAll("/", " OR ").replace(/ WITH LLVM-exception/g, "");
  const parse = (tokens) => {
    const or = () => {
      let ok = and();
      while (tokens[0] === "OR") {
        tokens.shift();
        const next = and();
        ok = ok || next;
      }
      return ok;
    };
    const and = () => {
      let ok = atom();
      while (tokens[0] === "AND") {
        tokens.shift();
        const next = atom();
        ok = ok && next;
      }
      return ok;
    };
    const atom = () => {
      const token = tokens.shift();
      if (token !== "(") return ALLOWED.has(token);
      const ok = or();
      tokens.shift();
      return ok;
    };
    return or();
  };
  return parse(text.replace(/([()])/g, " $1 ").trim().split(/\s+/));
}

const texts = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && /^(licen[cs]e|copying|notice|unlicense)/i.test(f.name))
    .map((f) => readFileSync(join(dir, f.name), "utf8").replaceAll("\r\n", "\n").trim())
    .filter((t) => t !== "");

function rustPackages() {
  const metadata = JSON.parse(
    execFileSync("cargo", ["metadata", "--format-version", "1", "--locked", "--filter-platform", "x86_64-pc-windows-msvc", "--manifest-path", "src-tauri/Cargo.toml"], {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    }),
  );
  const nodes = new Map(metadata.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set();
  const queue = [metadata.resolve.root];
  while (queue.length > 0) {
    const id = queue.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    // Dépendances normales seulement : ni celles des tests, ni celles de compilation.
    for (const dep of nodes.get(id).deps) if (dep.dep_kinds.some((k) => k.kind === null)) queue.push(dep.pkg);
  }
  return metadata.packages
    .filter((p) => seen.has(p.id) && p.id !== metadata.resolve.root)
    .map((p) => ({ origin: "Rust", name: p.name, version: p.version, licence: p.license ?? "?", url: p.repository ?? "", texts: texts(dirname(p.manifest_path)) }));
}

function npmPackages() {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  return Object.entries(lock.packages)
    .filter(([path, p]) => path !== "" && !p.dev && existsSync(path))
    .map(([path]) => {
      const p = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
      const url = (typeof p.repository === "string" ? p.repository : (p.repository?.url ?? "")).replace(/^git\+/, "").replace(/\.git$/, "");
      return { origin: "JavaScript", name: p.name, version: p.version, licence: p.license ?? "?", url, texts: texts(path) };
    });
}

const packages = [...npmPackages(), ...rustPackages()].sort((a, b) => a.origin.localeCompare(b.origin) || a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const refused = packages.filter((p) => !allowed(p.licence) && !(p.licence === "MPL-2.0" && MPL_FROM_TAURI.has(p.name)));
const without = packages.filter((p) => p.texts.length === 0);

// Un même texte n'est écrit qu'une fois, précédé de tous les paquets concernés.
const byText = new Map();
for (const p of packages) for (const t of p.texts) byText.set(t, [...(byText.get(t) ?? []), `${p.name} ${p.version}`]);
const fonts = readdirSync("src-tauri/fonts", { recursive: true })
  .map(String)
  .filter((f) => /licen[cs]e.*\.(txt|md)$/i.test(f));
for (const f of fonts) byText.set(readFileSync(join("src-tauri/fonts", f), "utf8").replaceAll("\r\n", "\n").trim(), [`Police (${f})`]);

const rule = "=".repeat(78);
mkdirSync("src-tauri/resources", { recursive: true });
writeFileSync(
  "src-tauri/resources/LICENCES-TIERS.txt",
  [
    "CV Strategist : composants tiers et licences",
    "",
    "Liste des composants",
    "",
    ...packages.map((p) => `- ${p.name} ${p.version} (${p.licence})${p.url ? ` : ${p.url}` : ""}`),
    "",
    ...[...byText].map(([text, names]) => `${rule}\n${[...new Set(names)].join(", ")}\n${rule}\n\n${text}\n`),
  ].join("\n"),
);

const table = (origin) => packages.filter((p) => p.origin === origin).map((p) => `| ${p.name} | ${p.version} | ${p.licence} |`);
writeFileSync(
  "docs/LICENCES_TIERS.md",
  [
    "# Dépendances livrées et licences",
    "",
    "Fichier généré par `npm run licences` : ne pas le modifier à la main. Les textes complets sont installés avec l'application (`LICENCES-TIERS.txt`). Outils de développement et de test non compris.",
    "",
    `Polices embarquées (OFL-1.1) : ${fonts.map((f) => `\`${f.replaceAll("\\", "/")}\``).join(", ")}, et Source Serif 4 pour l'interface.`,
    "",
    `Sans fichier de licence dans le paquet publié (${without.length}) : ${without.map((p) => p.name).join(", ") || "aucun"}. Leur licence est celle déclarée ci-dessous.`,
    "",
    `Sous MPL-2.0, imposées par Tauri et utilisées sans modification (code source : adresse du dépôt dans \`LICENCES-TIERS.txt\`) : ${packages.filter((p) => p.licence === "MPL-2.0").map((p) => p.name).join(", ")}.`,
    "",
    "## JavaScript",
    "",
    "| Paquet | Version | Licence |",
    "|---|---|---|",
    ...table("JavaScript"),
    "",
    "## Rust",
    "",
    "| Paquet | Version | Licence |",
    "|---|---|---|",
    ...table("Rust"),
    "",
  ].join("\n"),
);

console.log(`${packages.length} composants, ${byText.size} textes, ${without.length} sans texte.`);
if (refused.length > 0) {
  console.error("Licences non admises :", refused.map((p) => `${p.name} ${p.version} (${p.licence})`).join(", "));
  process.exitCode = 1;
}
