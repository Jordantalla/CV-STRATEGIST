// Dossier à envoyer aux utilisateurs : installateur, LISEZ-MOI, guide PDF, et le .zip.
// Usage, après `npm run tauri build` : node scripts/livraison.mjs
// Résultat dans livraison/ (ignoré par git : on n'y commite pas de binaire).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const setupName = `CV Strategist_${version}_x64-setup.exe`;
const setup = resolve("src-tauri/target/release/bundle/nsis", setupName);
if (!existsSync(setup)) throw new Error(`Installateur absent : ${setup}. Lancez d'abord npm run tauri build.`);

const name = `CV-Strategist-${version}`;
const root = resolve("livraison");
const dir = join(root, name);
rmSync(dir, { recursive: true, force: true });
rmSync(`${dir}.zip`, { force: true });
mkdirSync(dir, { recursive: true });

copyFileSync(setup, join(dir, setupName));
const sha256 = createHash("sha256").update(readFileSync(setup)).digest("hex").toUpperCase();

// Bloc-notes lit mieux les fins de ligne Windows.
const readme = readFileSync("docs/LISEZ-MOI.txt", "utf8")
  .replace(/\r\n/g, "\n")
  .replaceAll("{VERSION}", version)
  .replaceAll("{SETUP}", setupName)
  .replaceAll("{SHA256}", sha256)
  .replace(/\n/g, "\r\n");
writeFileSync(join(dir, "LISEZ-MOI.txt"), "\uFEFF" + readme);

execFileSync(process.execPath, ["scripts/guide-pdf.mjs", dir], { stdio: "inherit" });

execFileSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${dir.replaceAll("'", "''")}' -DestinationPath '${`${dir}.zip`.replaceAll("'", "''")}'`], { stdio: "inherit" });
const zipHash = createHash("sha256").update(readFileSync(`${dir}.zip`)).digest("hex").toUpperCase();
console.log(`Dossier : ${dir}\nArchive : ${dir}.zip\nSHA-256 installateur : ${sha256}\nSHA-256 archive : ${zipHash}`);
