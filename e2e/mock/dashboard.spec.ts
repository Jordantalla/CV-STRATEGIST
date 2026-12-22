import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { expect, IpcErrorFor, test } from "./setup";

/** Tableau de bord (§9, L26) : page d'accueil, chiffres reliés à leur liste. */
const INFO = { company: "Société fictive", location: null, contractType: null, experienceLevel: null };
const SPLUNK = { category: "tool", label: "Splunk", importance: "mandatory", origin: "rule", quote: null };
function seedOffer(backend: MockBackend, title: string, requirements: unknown[] | null) {
  const { id } = backend.handlerOf("job_offer_create")?.({ input: { ...INFO, title, targetId: null, source: "text", text: "Texte fictif" } }) as { id: string };
  if (requirements) backend.handlerOf("job_offer_review_save")?.({ id, input: { ...INFO, text: "Texte fictif", requirements } });
  return id;
}
const seedApp = (backend: MockBackend, input: Record<string, unknown>) =>
  backend.handlerOf("application_create")?.({ input: { company: "Société fictive", position: "Analyste SOC", status: "sent", ...input } });
const figure = (page: import("@playwright/test").Page, name: string) => page.getByRole("link", { name: new RegExp(`^\\d+ ${name}$`) });

test("accueil vide : chiffres à zéro, chaque bloc dit quoi faire", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#/accueil");
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Tableau de bord" })).toHaveAttribute("aria-current", "page");
  await expect(figure(page, "CV créé")).toHaveText("0CV créé");
  await expect(figure(page, "En cours")).toHaveAttribute("href", "#/candidatures/en-cours");
  await expect(page.getByRole("region", { name: "Derniers CV modifiés" }).getByRole("link", { name: "Créer un CV" })).toHaveAttribute("href", "#/cv");
  await expect(page.getByRole("region", { name: "Compétences à développer" })).toContainText("Aucune offre aux exigences vérifiées.");
});

test("chiffres, alertes, compétences demandées et à développer, d'après les données", async ({ page, backend }) => {
  const reviewed = seedOffer(backend, "Analyste SOC", [SPLUNK]);
  seedOffer(backend, "Analyste N2", [{ ...SPLUNK, importance: "desired" }]);
  seedOffer(backend, "Offre à vérifier", null);
  seedApp(backend, { followUpOn: "2026-01-05" });
  seedApp(backend, { position: "Auditeur GRC", status: "interview", cvLabel: null });
  seedApp(backend, { position: "Brouillon", status: "to_prepare" });
  await page.goto("/");

  await expect(figure(page, "Candidatures")).toHaveText("3Candidatures");
  await expect(figure(page, "En cours")).toHaveText("2En cours");
  await expect(figure(page, "Avec entretien")).toHaveText("1Avec entretien");
  await expect(figure(page, "Relance à faire")).toHaveText("1Relance à faire");

  const todo = page.getByRole("region", { name: "À faire" });
  await expect(todo).toContainText("Relance « Analyste SOC — Société fictive » : 5 janvier 2026, dépassée.");
  await expect(todo).toContainText("Offre « Offre à vérifier » : exigences pas encore vérifiées.");
  await expect(todo).toContainText("Candidature « Auditeur GRC — Société fictive » : envoyée, sans le CV envoyé noté.");
  await expect(todo).not.toContainText("Brouillon");

  await expect(page.getByRole("region", { name: "Compétences souvent demandées" })).toContainText("Splunk — 2 offres, obligatoire dans 1");
  await expect(page.getByRole("region", { name: "Compétences à développer" })).toContainText("Splunk — absente du profil, 2 offres, obligatoire dans 1");
  await expect(page.getByRole("region", { name: "Dernières offres analysées" }).getByRole("link", { name: "Analyste SOC — Société fictive" })).toHaveAttribute("href", `#/offres/${reviewed}/correspondance`);

  // L31 : chaque chiffre ouvre la liste correspondante, déjà filtrée.
  await figure(page, "Avec entretien").click();
  await expect(page.getByRole("heading", { level: 1, name: "Candidatures" })).toBeVisible();
  await expect(page.getByText("Ouvert depuis le tableau de bord : seulement « Avec entretien » (1 sur 3).")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Candidatures" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByText("Auditeur GRC").first()).toBeVisible();
  await expect(page.getByText("Brouillon")).toHaveCount(0);
  await page.getByRole("link", { name: "Voir toutes les candidatures" }).click();
  await expect(page.getByRole("status").filter({ hasText: "3 candidatures." })).toBeVisible();
  await page.goBack();
  await page.goBack();
  await figure(page, "Relance à faire").click();
  await expect(page.getByText("seulement « Relances à faire » (1 sur 3)")).toBeVisible();
});

test("une offre illisible n'empêche pas le reste ; un échec général se réessaie", async ({ page, backend }) => {
  seedOffer(backend, "Analyste SOC", [SPLUNK]);
  backend.on("job_offer_review_get", IpcErrorFor({ kind: "storage" }));
  await page.goto("/");
  await expect(page.getByText("Un CV ou une offre n'a pas pu être lu")).toBeVisible();
  await expect(page.getByRole("region", { name: "Dernières offres analysées" })).toContainText("Analyste SOC");

  backend.on("cv_list", IpcErrorFor({ kind: "storage" }));
  await page.goto("/#/objectifs");
  await page.goto("/#/accueil");
  await expect(page.getByRole("button", { name: "Réessayer" })).toBeVisible();
  backend.on("cv_list", () => []);
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "À faire" })).toBeVisible();
});

test("tableau de bord à trois largeurs : pas de débordement, aucune violation d'accessibilité", async ({ page, backend }) => {
  seedOffer(backend, "Une offre au titre particulièrement long pour vérifier le retour à la ligne", [SPLUNK]);
  seedApp(backend, { followUpOn: "2026-01-05" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: "À faire" })).toBeVisible();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations, `largeur ${width}`).toEqual([]);
  }
});

test("nombre de pages de chaque CV et dépassement de la limite choisie (L33)", async ({ page, backend }) => {
  backend.handlerOf("cv_create")?.({ input: { title: "CV fictif", targetId: null, template: "junior", start: "empty" } });
  await page.goto("/");
  const recent = page.getByRole("region", { name: "Derniers CV modifiés" });
  await expect(recent).toContainText("CV fictif — modifié le");
  await expect(recent).toContainText("· 1 page");
  await expect(page.getByRole("region", { name: "À faire" })).not.toContainText("mise en page");

  // Le modèle Junior vise une page : deux pages dépassent la limite.
  backend.layoutPages = 2;
  await page.reload();
  await expect(recent).toContainText("· 2 pages (limite choisie : 1)");
  await expect(page.getByRole("region", { name: "À faire" })).toContainText(/CV « CV fictif » : .* ; 1 problème de mise en page\./);

  // Sans compilation possible, le reste du tableau de bord s'affiche.
  backend.on("cv_layout_check", IpcErrorFor({ kind: "render" }));
  await page.reload();
  await expect(recent).toContainText("CV fictif — modifié le");
  await expect(recent).not.toContainText("page");
});
