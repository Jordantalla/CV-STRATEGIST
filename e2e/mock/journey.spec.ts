import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { fillProfile } from "./cvHelpers";
import { expect, IpcErrorFor, section, test } from "./setup";

/** Parcours guidé (§10.3, L23) : neuf étapes, chacune vers l'écran habituel. */
const INFO = { company: "Société fictive", location: null, contractType: null, experienceLevel: null };
function seedOffer(backend: MockBackend, title = "Analyste SOC") {
  return (backend.handlerOf("job_offer_create")?.({ input: { ...INFO, title, targetId: null, source: "text", text: "Texte fictif" } }) as { id: string }).id;
}
const steps = (page: import("@playwright/test").Page) => page.getByRole("list", { name: "Étapes du parcours" });

test("progression visible, étapes lues dans les données ou marquées à la main ; quitter et reprendre", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/parcours");
  await expect(page.getByRole("heading", { level: 1, name: "Parcours guidé" })).toBeVisible();
  await expect(page.getByText("Aucune offre pour l'instant.")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Étape en cours : 1 sur 9 · 0 faite.");
  await expect(steps(page).getByRole("listitem").nth(1)).toContainText("Disponible une fois l'offre choisie");

  const id = seedOffer(backend);
  await page.reload();
  await page.getByLabel("Offre", { exact: true }).selectOption(id);
  // Poste et texte : faits ; contrat à indiquer.
  await expect(page.getByRole("status")).toHaveText("Étape en cours : 2 sur 9 · 2 faites.");
  const current = steps(page).locator('[aria-current="step"]');
  await expect(current).toContainText("2. Choisir le contrat — à faire, étape en cours");
  await expect(current.getByRole("link", { name: "Ouvrir l'offre" })).toHaveAttribute("href", `#/offres/${id}`);

  // Contrat et exigences renseignés ailleurs : relus au retour.
  backend.handlerOf("job_offer_review_save")?.({ id, input: { ...INFO, contractType: "internship", text: "Texte fictif", requirements: [{ category: "tool", label: "Splunk", importance: "mandatory", origin: "rule", quote: null }] } });
  await page.reload();
  await expect(page.getByRole("status")).toHaveText("Étape en cours : 5 sur 9 · 4 faites.");
  await current.getByRole("checkbox", { name: "J'ai terminé l'étape 5" }).check();
  await expect(current).toContainText("6. Générer le CV");
  await expect(current.getByRole("link", { name: "Préparer le CV" })).toHaveAttribute("href", `#/offres/${id}/cv`);
  await expect(steps(page).getByRole("listitem").nth(6)).toContainText("Disponible une fois le CV préparé");

  // Quitter puis revenir : l'offre suivie et les marques sont gardées.
  await page.getByRole("link", { name: "Profil" }).click();
  await page.getByRole("link", { name: "Parcours guidé" }).click();
  await expect(page.getByLabel("Offre", { exact: true })).toHaveValue(id);
  await expect(page.getByRole("status")).toHaveText("Étape en cours : 6 sur 9 · 5 faites.");
  await steps(page).getByRole("checkbox", { name: "J'ai terminé l'étape 5" }).uncheck();
  await expect(page.getByRole("status")).toHaveText("Étape en cours : 5 sur 9 · 4 faites.");

  // Offre supprimée entre-temps : dit, et on repart de l'étape 1.
  backend.handlerOf("job_offer_delete")?.({ id });
  await page.reload();
  await expect(page.getByText("L'offre suivie jusqu'ici a été supprimée.")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Étape en cours : 1 sur 9 · 0 faite.");
});

test("lecture impossible expliquée ; état gardé abîmé ignoré ; trois largeurs sans défaut d'accessibilité", async ({ page, backend }) => {
  seedOffer(backend, "Une offre au titre très long pour vérifier le retour à la ligne sur un écran étroit");
  await page.goto("/#/parcours");
  await page.evaluate(() => localStorage.setItem("cv-strategist.parcours", "{abîmé"));
  await page.reload();
  await expect(page.getByLabel("Offre", { exact: true })).toHaveValue("");
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations, `largeur ${width}`).toEqual([]);
  }
  backend.on("cv_list", IpcErrorFor({ kind: "storage" }));
  await page.reload();
  await expect(section(page, "Étapes")).toHaveCount(0);
  await expect(page.getByText(/enregistr|stockage|lire/i).first()).toBeVisible();
});
