/**
 * Lance l'application réelle (exécutable de développement) dans un
 * environnement isolé, puis s'y connecte par le protocole de débogage de
 * WebView2. Rien ne touche aux données ni au coffre de l'utilisateur :
 * dossier de données, profil WebView2 et nom des secrets sont temporaires.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as base, chromium, expect, type Browser, type Page } from "@playwright/test";

const EXE = join(process.cwd(), "src-tauri", "target", "debug", "cv-strategist.exe");
const CDP_PORT = 9334;

export interface RealApp {
  page: Page;
  dataDir: string;
  secretNamespace: string;
  pid: number;
}

async function waitForCdp(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const pages = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json()) as Array<{ type: string; url: string }>;
      if (pages.some((p) => p.type === "page" && p.url.startsWith("http://localhost:1420"))) return;
    } catch {
      // l'application démarre encore
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("L'application n'a pas ouvert son interface à temps.");
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- aucune fixture par test
export const test = base.extend<{}, { app: RealApp }>({
  app: [
    async ({}, use) => {
      if (!existsSync(EXE)) throw new Error("Exécutable absent : lancez `npm run e2e:app` (il compile d'abord).");
      const root = mkdtempSync(join(tmpdir(), "cv-strategist-e2e-"));
      const dataDir = join(root, "data");
      const secretNamespace = `CV Strategist e2e ${process.pid}`;
      // Une clé d'API fictive, comme l'aurait laissée la version 0.2 : l'application doit l'effacer au démarrage (D-039).
      spawnSync("cmdkey", [`/generic:${secretNamespace}/ai-api-key`, "/user:ai-api-key", "/pass:sk-fictive-ancienne-cle-0123"], { stdio: "ignore" });
      const child: ChildProcess = spawn(EXE, [], {
        env: {
          ...process.env,
          WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT}`,
          WEBVIEW2_USER_DATA_FOLDER: join(root, "webview"),
          CV_STRATEGIST_DATA_DIR: dataDir,
          CV_STRATEGIST_SECRET_NAMESPACE: secretNamespace,
          // Lien d'offre : contrôlé et accepté, mais aucun navigateur n'est ouvert pendant les tests.
          CV_STRATEGIST_NO_BROWSER: "1",
        },
        stdio: "ignore",
      });
      let browser: Browser | undefined;
      try {
        await waitForCdp(60_000);
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
        const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("http://localhost:1420"));
        if (!page) throw new Error("Page de l'application introuvable.");
        await use({ page, dataDir, secretNamespace, pid: child.pid ?? 0 });
      } finally {
        await browser?.close().catch(() => undefined);
        if (child.pid) spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        // Filet de sécurité : aucun secret de test ne doit rester dans Windows.
        spawnSync("cmdkey", [`/delete:${secretNamespace}/ai-api-key`], { stdio: "ignore" });
        await new Promise((r) => setTimeout(r, 500));
        rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      }
    },
    { scope: "worker" },
  ],
});

export { expect };

/** Liste brute des identifiants Windows (pour vérifier le coffre). */
export function credentialTargets(): string {
  return spawnSync("cmdkey", ["/list"], { encoding: "utf8" }).stdout ?? "";
}
