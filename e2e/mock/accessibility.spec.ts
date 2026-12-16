import AxeBuilder from "@axe-core/playwright";
import { expect, section, test } from "./setup";

/** Règles WCAG 2.0 à 2.2, niveaux A et AA (cible du projet). */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("aucune violation WCAG A/AA détectée automatiquement (états ordinaires)", async ({ page, backend }) => {
  backend.on("api_key_status", () => ({ present: true, hint: "…abcd" }));
  await page.goto("/");
  await expect(section(page, /Rendu Typst/).getByRole("img", { name: /page 1/i })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
});

test("aucune violation WCAG A/AA détectée automatiquement (états d'erreur)", async ({ page }) => {
  await page.goto("/");
  const targets = section(page, /Stockage local/);
  await targets.getByRole("button", { name: /ajouter/i }).click();
  await expect(targets.getByRole("alert")).toBeVisible();
  const key = section(page, /Clé d'API/);
  await key.getByLabel("Clé d'API").fill("sk avec espaces");
  await key.getByRole("button", { name: "Enregistrer la clé" }).click();
  await expect(key.getByRole("status")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
});

test("navigation au clavier : chaque contrôle reçoit un focus visible, dans l'ordre de lecture", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Connecté")).toBeVisible();
  const visited: string[] = [];
  // Parcourt tous les contrôles jusqu'à revenir en haut de la page.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const label = el.getAttribute("aria-label") ?? ((el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? "").trim().slice(0, 30);
      return { label: `${el.tagName} ${label}`, visible: s.outlineStyle !== "none" && s.outlineWidth !== "0px" };
    });
    if (focus === null) break;
    expect(focus.visible, `focus visible sur ${focus.label}`).toBe(true);
    visited.push(focus.label);
  }
  expect(visited[0]).toMatch(/Intitulé de l'objectif/);
  expect(visited.at(-1)).toMatch(/Clé d'API/);
  expect(visited.length).toBeGreaterThanOrEqual(11);
});
