import { defineConfig } from "@playwright/test";

/**
 * Deux familles de tests de bout en bout :
 * - `mock` : l'interface dans Edge avec un faux processus natif (rapide, tous les états) ;
 * - `app`  : l'application réelle (WebView2 + Rust), pilotée par le protocole de débogage.
 * Edge est déjà installé sur Windows : aucun navigateur n'est téléchargé.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: { locale: "fr-FR", trace: "retain-on-failure" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:1420",
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    {
      name: "mock",
      testDir: "e2e/mock",
      use: { channel: "msedge", baseURL: "http://localhost:1420", viewport: { width: 1280, height: 800 } },
    },
    {
      name: "app",
      testDir: "e2e/app",
      // Une seule instance de l'application à la fois.
      workers: 1,
      fullyParallel: false,
      timeout: 120_000,
    },
  ],
});
