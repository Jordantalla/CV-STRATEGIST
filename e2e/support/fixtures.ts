import { readFileSync } from "node:fs";
import { test as base, expect } from "@playwright/test";
import { MockBackend } from "./mockBackend";

/** Test avec un faux processus natif installé avant le chargement de la page. */
export const test = base.extend<{ backend: MockBackend }>({
  // `auto` : installé dans chaque test, même s'il ne manipule pas `backend`.
  backend: [
    async ({ page }, use) => {
      const backend = new MockBackend();
      await backend.install(page);
      await use(backend);
    },
    { auto: true },
  ],
});

export { expect };

export const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../tests/fixtures/${name}`, import.meta.url)));

/** Section de l'écran par son titre (h2). */
export const section = (page: import("@playwright/test").Page, title: RegExp | string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: title }) });
