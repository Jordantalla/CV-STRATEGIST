import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { expect, IpcError, test } from "./setup";

/** L25 : vue Kanban, relances à faire, ouverture du lien de l'offre. */
function seed(backend: MockBackend, input: Record<string, unknown>) {
  return backend.handlerOf("application_create")?.({ input: { status: "sent", ...input } }) as { id: string };
}
const column = (page: import("@playwright/test").Page, name: string) => page.getByRole("region", { name: new RegExp(`^${name} `) });

test("Kanban : déplacer une carte au clavier, le focus la suit, l'historique s'allonge ; vue gardée", async ({ page, backend }) => {
  const { id } = seed(backend, { company: "Société fictive", position: "Analyste SOC" });
  seed(backend, { company: "Autre", position: "Auditeur GRC", status: "to_prepare" });
  await page.goto("/#/candidatures");
  await page.getByRole("radio", { name: "Kanban, par statut" }).check();
  await expect(page.getByRole("region")).toHaveCount(9);
  await expect(column(page, "Envoyée")).toContainText("Analyste SOC");
  await expect(column(page, "Entretien")).toContainText("Aucune.");

  const select = page.getByLabel("Statut de Analyste SOC — Société fictive");
  await select.focus();
  await select.selectOption("interview");
  await expect(page.getByRole("status").filter({ hasText: "« Analyste SOC — Société fictive » : statut Entretien." })).toBeVisible();
  await expect(column(page, "Entretien")).toContainText("Analyste SOC");
  await expect(column(page, "Envoyée")).toContainText("Aucune.");
  await expect(page.getByLabel("Statut de Analyste SOC — Société fictive")).toBeFocused();
  expect((backend.applications.find((a) => a.id === id)?.history as unknown[]).length).toBe(2);

  // La vue choisie est gardée ; les filtres s'appliquent aussi aux colonnes.
  await page.reload();
  await expect(page.getByRole("radio", { name: "Kanban, par statut" })).toBeChecked();
  await page.getByRole("search").getByLabel("Poste").fill("grc");
  await expect(column(page, "Entretien")).toContainText("Aucune.");
  await expect(column(page, "À préparer")).toContainText("Auditeur GRC");

  // Un refus laisse la carte en place et le dit.
  backend.on("application_update", () => {
    throw new IpcError({ kind: "storage" });
  });
  await page.getByLabel("Statut de Auditeur GRC — Autre").selectOption("sent");
  await expect(page.getByRole("alert")).toContainText("« Auditeur GRC — Autre » n'a pas changé de statut.");
  await expect(column(page, "À préparer")).toContainText("Auditeur GRC");
});

test("Kanban : glisser une carte dans une autre colonne change son statut (L33)", async ({ page, backend }) => {
  const { id } = seed(backend, { company: "Société fictive", position: "Analyste SOC" });
  await page.goto("/#/candidatures");
  await page.getByRole("radio", { name: "Kanban, par statut" }).check();
  const card = page.locator(`[data-card="${id}"]`);
  await expect(card).toHaveAttribute("draggable", "true");

  await card.dragTo(page.locator('[data-column="interview"]'), { sourcePosition: { x: 40, y: 14 } });
  await expect(page.getByRole("status").filter({ hasText: "« Analyste SOC — Société fictive » : statut Entretien." })).toBeVisible();
  await expect(column(page, "Entretien")).toContainText("Analyste SOC");
  expect(backend.applications.find((a) => a.id === id)?.status).toBe("interview");

  // Lâchée dans sa propre colonne : rien n'est enregistré.
  const updates = backend.callsOf("application_update").length;
  await card.dragTo(page.locator('[data-column="interview"]'), { sourcePosition: { x: 40, y: 14 } });
  expect(backend.callsOf("application_update")).toHaveLength(updates);

  // Formulaire ouvert : les cartes ne se glissent plus.
  await page.getByRole("button", { name: "Modifier la candidature Analyste SOC — Société fictive" }).click();
  await expect(card).toHaveAttribute("draggable", "false");
});

test("relances à faire en tête ; lien de l'offre ouvert par Rust, sur identifiant seulement", async ({ page, backend }) => {
  const { id } = seed(backend, { company: "Société fictive", position: "Analyste SOC", followUpOn: "2026-01-05", nextAction: "Relancer par e-mail", offerUrl: "https://exemple.fr/offres/42" });
  seed(backend, { company: "Close", position: "Poste refusé", status: "rejected", followUpOn: "2026-01-05" });
  seed(backend, { company: "Plus tard", position: "Poste futur", followUpOn: "2099-01-01" });
  await page.goto("/#/candidatures");
  const due = page.getByRole("region", { name: "À relancer : 1" });
  await expect(due).toContainText("Analyste SOC — Société fictive — 5 janvier 2026, dépassée · Relancer par e-mail");
  await expect(due).not.toContainText("Poste refusé");

  const row = page.getByRole("row").filter({ hasText: "Analyste SOC" });
  await row.getByText("Détails").click();
  await row.getByRole("button", { name: "Ouvrir l'offre Analyste SOC — Société fictive dans le navigateur" }).click();
  await expect(row.getByText("Lien ouvert dans votre navigateur.")).toBeVisible();
  expect(backend.callsOf("application_open_url").at(-1)).toEqual({ id });

  backend.on("application_open_url", () => {
    throw new IpcError({ kind: "validation", field: "offerUrl", code: "open_failed" });
  });
  await row.getByRole("button", { name: /^Ouvrir l'offre/ }).click();
  await expect(row.getByText(/aucun navigateur ne semble configuré/)).toBeVisible();
});

test("Kanban à trois largeurs : pas de débordement, aucune violation d'accessibilité", async ({ page, backend }) => {
  seed(backend, { company: "Une entreprise au nom particulièrement long pour l'essai", position: "Analyste SOC", followUpOn: "2026-01-05" });
  await page.goto("/#/candidatures");
  await page.getByRole("radio", { name: "Kanban, par statut" }).check();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations, `largeur ${width}`).toEqual([]);
  }
});
