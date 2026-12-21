import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { expect, IpcErrorFor, test } from "./setup";

const INFO = { company: null, location: null, contractType: null, experienceLevel: null };
const TEXT = "Profil\nTexte fictif";

function seed(backend: MockBackend, requirements: Record<string, unknown>[]): string {
  const offer = backend.handlerOf("job_offer_create")?.({ input: { ...INFO, title: "Analyste GRC", targetId: null, source: "text", text: TEXT } }) as { id: string };
  if (requirements.length > 0) backend.handlerOf("job_offer_review_save")?.({ id: offer.id, input: { ...INFO, text: TEXT, requirements } });
  return offer.id;
}
const req = (category: string, label: string, importance: string | null = "mandatory") => ({ category, label, importance, origin: "rule", quote: null });

function profile(backend: MockBackend) {
  const experience = backend.handlerOf("experience_create")?.({
    input: { kind: "internship", title: "Stagiaire GRC", organization: "Société fictive", contractType: null, startDate: "2025-01", endDate: "2025-07", isCurrent: false, location: null, tools: "Excel, Tableau", items: [] },
  }) as { id: string };
  backend.handlerOf("project_create")?.({
    input: { name: "Projet <b>fictif</b>", kind: "personal", status: null, goal: null, context: null, description: null, technologies: "m".repeat(300), contributions: null, results: null, repoUrl: null, demoUrl: null },
  });
  backend.handlerOf("skill_create")?.({
    input: { name: "ISO 27001", category: "business", declaredLevel: null, masteryStatus: "professional", usageContext: null, evidence: [] },
  });
  return experience.id;
}

test("rapport : manques obligatoires en tête, preuves, éléments à valoriser, conseils", async ({ page, backend }) => {
  profile(backend);
  seed(backend, [
    req("tool", "Excel"),
    req("tool", "Power BI", "desired"),
    req("tool", "Splunk"),
    req("skill", "ISO 27001"),
    req("tool", "Jira", "complementary"),
    req("mission", "Suivre les risques", null),
  ]);
  await page.goto("/#/offres");
  await page.getByRole("link", { name: "Comparer à mon profil l'offre Analyste GRC" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Correspondance : Analyste GRC" })).toBeFocused();
  await expect(page.getByText("5 exigences : 1 directe, 1 transférable, 1 à confirmer, 2 absentes")).toBeVisible();

  // Le premier titre de section est celui des manques obligatoires.
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Obligatoires et absentes de votre profil (1)");
  await expect(page.getByRole("list", { name: "Exigences obligatoires absentes" })).toContainText("Splunk");

  const strong = page.getByRole("list", { name: "Points forts", exact: true });
  await expect(strong).toContainText("Correspondance directe");
  await expect(strong.getByRole("list", { name: "Preuves pour Excel" })).toContainText("Stagiaire GRC — Société fictive (Stage) : « Excel, Tableau »");
  await expect(page.getByRole("list", { name: "À renforcer ou à confirmer" })).toContainText("vous utilisez Tableau, du même domaine");
  await expect(page.getByRole("list", { name: "Autres absences" })).toContainText("Jira");
  await expect(page.getByRole("list", { name: "À valoriser" })).toContainText("Répond à : Excel, Power BI");
  await page.getByText(/sans lien reconnu avec une exigence/).click();
  await expect(page.getByRole("list", { name: "Secondaires" })).toContainText("Projet <b>fictif</b>");
  await expect(page.getByText(/Rattachez un justificatif .* « ISO 27001 »/)).toBeVisible();

  // La preuve mène à la rubrique du profil ; rien n'est modifié par le rapport.
  await strong.getByRole("link", { name: /Stagiaire GRC/ }).click();
  await expect(page).toHaveURL(/#\/profil\/experiences$/);
  expect(backend.calls.filter((c) => /_(create|update|save|delete)$/.test(c.cmd))).toHaveLength(0);
});

test("offre non vérifiée, sans exigence, dépassée, introuvable ou illisible", async ({ page, backend }) => {
  const id = seed(backend, []);
  await page.goto("/#/offres");
  await expect(page.getByRole("link", { name: /Comparer à mon profil/ })).toHaveCount(0);
  await page.goto(`/#/offres/${id}/correspondance`);
  await expect(page.getByText("Les exigences de cette offre ne sont pas encore vérifiées.")).toBeVisible();
  await page.getByRole("link", { name: "Vérifier les exigences" }).click();
  await expect(page).toHaveURL(new RegExp(`${id}$`));

  backend.handlerOf("job_offer_review_save")?.({ id, input: { ...INFO, text: TEXT, requirements: [req("tool", "Excel")] } });
  backend.handlerOf("job_offer_update")?.({ id, input: { ...INFO, title: "Analyste GRC", targetId: null, source: "text", text: "Autre texte" } });
  await page.goto(`/#/offres/${id}/correspondance`);
  await expect(page.getByText(/ce rapport porte sur l'ancien texte/)).toBeVisible();

  await page.goto("/#/offres/00000000-0000-7000-8000-000000000000/correspondance");
  await expect(page.getByRole("heading", { name: "Offre introuvable" })).toBeVisible();
  backend.on("skill_list", IpcErrorFor({ kind: "storage" }));
  await page.goto(`/#/offres/${id}/correspondance`);
  await expect(page.getByRole("alert")).toBeVisible();
});

test("accessibilité et débordement à trois largeurs", async ({ page, backend }) => {
  profile(backend);
  const id = seed(backend, [req("tool", "Excel"), req("tool", "Splunk"), req("tool", "Power BI"), req("tool", "x".repeat(200), "desired")]);
  await page.goto(`/#/offres/${id}/correspondance`);
  for (const summary of [/sans lien reconnu avec une exigence/, "Voir les points, exigence par exigence", "Régler les pondérations"]) await page.getByText(summary).click();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 800 });
    const main = page.getByRole("main");
    expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `largeur ${width}`).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => v.id), `largeur ${width}`).toEqual([]);
  }
});

test("score : calcul visible, manque obligatoire rappelé, pondérations réglables", async ({ page, backend }) => {
  profile(backend);
  // Compétences 0/3 ; outils : Excel 3/3, Splunk 0/3, Power BI 1/2 → 4 sur 8 = 50 %, poids 15 sur 45.
  const id = seed(backend, [req("tool", "Excel"), req("tool", "Splunk"), req("tool", "Power BI", "desired"), req("skill", "ISO 27001"), req("quality", "Rigueur")]);
  await page.goto(`/#/offres/${id}/correspondance`);
  const region = page.getByRole("region", { name: "Score de compatibilité" });
  await expect(region).toContainText("ni une probabilité d'embauche, ni le score d'un ATS");
  await expect(region.getByText("16 sur 100")).toBeVisible();
  await expect(region).toContainText("Jusqu'à 83 si tout");
  await expect(region).toContainText("Une exigence obligatoire est absente de votre profil, quel que soit le score : Splunk.");
  await expect(region).toContainText("repose sur 4 exigences seulement");
  await expect(region.getByRole("row", { name: /Outils et technologies/ })).toContainText("33,3 %4 sur 816,7");
  await expect(region.getByRole("row", { name: /Langues/ })).toContainText("Rien de demandé dans l'offre");
  await expect(region).toContainText("expériences, formation, certifications, langues");
  // Le manque obligatoire précède le score.
  await expect(page.getByRole("heading", { level: 2 }).nth(1)).toHaveText("Score de compatibilité");

  await region.getByText("Voir les points, exigence par exigence").click();
  await expect(region.getByRole("row", { name: /Power BI/ })).toContainText("Transférable1 sur 2");

  await region.getByText("Régler les pondérations").click();
  const skills = region.getByRole("textbox", { name: "Compétences techniques" });
  await skills.fill("abc");
  await region.getByRole("button", { name: "Enregistrer les pondérations" }).click();
  await expect(region.getByRole("alert")).toContainText("Entrez un nombre entier de 0 à 100.");
  await expect(skills).toBeFocused();
  await skills.fill("0");
  await region.getByRole("button", { name: "Enregistrer les pondérations" }).click();
  await expect(region.getByText("50 sur 100")).toBeVisible();
  await expect(region.getByRole("status")).toContainText("Pondérations enregistrées.");
  await page.reload();
  await expect(region.getByText("50 sur 100")).toBeVisible();

  await region.getByText("Régler les pondérations").click();
  await region.getByRole("button", { name: "Reprendre les valeurs conseillées" }).click();
  await region.getByRole("button", { name: "Enregistrer les pondérations" }).click();
  await expect(region.getByText("16 sur 100")).toBeVisible();

  backend.on("score_weights_save", IpcErrorFor({ kind: "storage" }));
  await skills.fill("70");
  await region.getByRole("button", { name: "Enregistrer les pondérations" }).click();
  await expect(region.getByRole("alert")).toBeVisible();
  await expect(skills).toHaveValue("70");
  await expect(region.getByText("16 sur 100")).toBeVisible();
});
