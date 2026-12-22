// Guide d'utilisation en PDF, pour le dossier à envoyer (sans dépendance) :
// docs/GUIDE_UTILISATEUR.md → HTML → PDF imprimé par Microsoft Edge en mode sans fenêtre.
// Usage : node scripts/guide-pdf.mjs <dossier de sortie>
// Seule la syntaxe Markdown du guide est prise en charge : titres, paragraphes,
// listes, tableaux, gras et code en ligne.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const out = resolve(process.argv[2] ?? "livraison");
mkdirSync(out, { recursive: true });
const md = readFileSync("docs/GUIDE_UTILISATEUR.md", "utf8").replace(/\r\n/g, "\n");
const version = JSON.parse(readFileSync("package.json", "utf8")).version;

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

const html = [];
const lines = md.split("\n");
for (let i = 0; i < lines.length; ) {
  const line = lines[i];
  if (line.trim() === "") { i++; continue; }
  const h = /^(#{1,3}) (.*)$/.exec(line);
  if (h) { html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
  if (line.startsWith("|")) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
    const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
    const [head, , ...body] = rows;
    html.push(`<table><thead><tr>${cells(head).map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
    continue;
  }
  const list = /^(\d+\.|-) /.exec(line);
  if (list) {
    const ordered = list[1] !== "-";
    const items = [];
    while (i < lines.length && /^(\d+\.|-) /.test(lines[i])) items.push(lines[i++].replace(/^(\d+\.|-) /, ""));
    const tag = ordered ? "ol" : "ul";
    html.push(`<${tag}>${items.map((it) => `<li>${inline(it)}</li>`).join("")}</${tag}>`);
    continue;
  }
  const para = [];
  while (i < lines.length && lines[i].trim() !== "" && !/^(#|\||\d+\. |- )/.test(lines[i])) para.push(lines[i++]);
  html.push(`<p>${inline(para.join(" "))}</p>`);
}

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Guide d'utilisation — CV Strategist ${version}</title>
<style>
@page { size: A4; margin: 18mm 18mm 20mm; }
body { font: 10.5pt/1.5 "Segoe UI", Calibri, sans-serif; color: #1a1c1e; }
h1 { font-size: 20pt; margin: 0 0 4pt; color: #1f4e79; }
h2 { font-size: 13.5pt; margin: 18pt 0 4pt; color: #1f4e79; border-bottom: 1px solid #c9cfd5; padding-bottom: 2pt; break-after: avoid; }
h3 { font-size: 11.5pt; margin: 12pt 0 3pt; break-after: avoid; }
p, li { margin: 0 0 5pt; } ul, ol { margin: 0 0 6pt; padding-left: 18pt; }
code { font: 9.5pt Consolas, monospace; background: #f1f3f5; padding: 0 2pt; }
table { border-collapse: collapse; width: 100%; margin: 4pt 0 8pt; break-inside: avoid; }
th, td { border: 1px solid #c9cfd5; padding: 3pt 6pt; text-align: left; vertical-align: top; }
th { background: #f1f3f5; }
.version { color: #5b636b; margin-bottom: 10pt; }
</style></head><body>
${html[0]}<p class="version">Version ${version}</p>
${html.slice(1).join("\n")}
</body></html>`;

const htmlFile = join(out, "guide.html");
writeFileSync(htmlFile, page);
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
if (!edge) throw new Error("Microsoft Edge introuvable : impossible d'imprimer le guide en PDF.");
const pdf = join(out, "Guide d'utilisation - CV Strategist.pdf");
// Profil Edge à part : sans lui, une fenêtre Edge déjà ouverte reprend la commande et rien n'est imprimé.
const profile = mkdtempSync(join(tmpdir(), "guide-pdf-"));
try {
  execFileSync(edge, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, "--no-pdf-header-footer", `--print-to-pdf=${pdf}`, pathToFileURL(htmlFile).href], { stdio: "ignore", timeout: 60_000 });
  // Edge rend la main avant d'avoir fini d'écrire : attendre un fichier complet (30 s au plus).
  for (let waited = 0; waited < 30_000; waited += 250) {
    if (existsSync(pdf) && statSync(pdf).size > 0 && readFileSync(pdf).subarray(-1024).includes("%%EOF")) break;
    await new Promise((r) => setTimeout(r, 250));
  }
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
rmSync(htmlFile);
if (!existsSync(pdf)) throw new Error("Le PDF du guide n'a pas été produit.");
console.log(pdf);
