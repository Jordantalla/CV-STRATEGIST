import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { createCv, fillProfile, ITEM_A, JOB, SKILL } from "./cvHelpers";
import { expect, IpcErrorFor, section, test } from "./setup";

/** Contrôle ATS face à une offre (L21) : mots-clés, rédaction, rapport gardé avec la version. */
const INFO = { company: null, location: null, contractType: null, experienceLevel: null };
const req = (label: string, importance = "mandatory") => ({ category: "tool", label, importance, origin: "rule", quote: null });

function seed(backend: MockBackend, title = "Analyste SOC", requirements = [req("Splunk"), req("Excel"), req("Jira", "desired")]) {
  const offer = backend.handlerOf("job_offer_create")?.({ input: { ...INFO, title, targetId: null, source: "text", text: "Texte fictif" } }) as { id: string };
  if (requirements.length > 0) backend.handlerOf("job_offer_review_save")?.({ id: offer.id, input: { ...INFO, text: "Texte fictif", requirements } });
  return offer.id;
}
function profile(backend: MockBackend) {
  fillProfile(backend);
  const job = backend.experiences.find((e) => e.id === JOB) as { tools: string | null; items: Array<{ id: string; text: string }> };
  for (const i of job.items) if (i.id === ITEM_A) i.text = "Suivi des des alertes dans Splunk";
  const skill = backend.skills.find((s) => s.id === SKILL) as Record<string, unknown>;
  backend.skills.push({ ...skill, id: "0193f000-0000-7000-9000-0000000000a2", name: "Excel", masteryStatus: "professional", evidence: [{ sourceType: "experience", sourceId: JOB }] });
}

test("mots-clés de l'offre : écrits, justifiables, manques réels ; rédaction ; rapport figé avec la version", async ({ page, backend }) => {
  profile(backend);
  const id = seed(backend);
  seed(backend, "Offre non vérifiée", []);
  await createCv(page);
  const ats = page.getByRole("region", { name: "Contrôle ATS" });
  await expect(ats.getByText("Non évalués : aucune offre choisie.")).toBeVisible();
  const picker = ats.getByLabel("Comparer à l'offre");
  await expect(picker.getByRole("option")).toHaveCount(2);
  await picker.selectOption(id);
  await expect(ats.getByText(/^2 sur 3 écrits sur ce CV : Splunk, Excel\./)).toBeVisible();
  await expect(ats.getByText("75 / 100")).toBeVisible();
  await expect(ats.getByRole("list", { name: "Manques réels" })).toContainText("Jira");

  // Rubrique Compétences retirée : Excel devient un ajout justifié, preuve à l'appui.
  await page.getByRole("checkbox", { name: "Afficher la rubrique Compétences sur ce CV" }).uncheck();
  await expect(ats.getByRole("list", { name: "À ajouter : votre profil le prouve" })).toContainText("Excel");
  await expect(ats.getByRole("list", { name: "Manques réels" })).not.toContainText("Excel");

  // Rédaction : signalée dans la liste commune, avec le lien vers la rubrique.
  await expect(ats.getByText(/Mot répété par erreur : « Suivi des des alertes dans Splunk »/)).toBeVisible();
  await expect(ats.getByText(/L'orthographe et la grammaire ne sont pas vérifiées/)).toBeVisible();

  const versions = section(page, "Versions enregistrées");
  await versions.getByLabel("Nom de la version").fill("Envoyée");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByRole("listitem")).toHaveCount(1);
  const sent = backend.callsOf("cv_version_create").at(-1) as { input: { report: { offer: { title: string }; keywords: { score: number } } } };
  expect(sent.input.report).toMatchObject({ offer: { title: "Analyste SOC" }, keywords: { score: 37 } });

  // Le CV change, la version garde son rapport.
  await page.getByRole("checkbox", { name: "Afficher la rubrique Compétences sur ce CV" }).check();
  await expect(ats.getByText("75 / 100")).toBeVisible();
  await versions.getByRole("button", { name: "Afficher la version Envoyée" }).click();
  await expect(ats.getByText(/Rapport enregistré avec cette version/)).toBeVisible();
  await expect(ats.getByText("37 / 100")).toBeVisible();
  await expect(picker).toHaveCount(0);

  // Version sans rapport (avant L21) : calculé maintenant, et dit.
  await page.getByRole("button", { name: "Revenir au CV en cours" }).click();
  for (const v of backend.versions) v.report = null;
  await versions.getByRole("button", { name: "Afficher la version Envoyée" }).click();
  await expect(ats.getByText(/Version enregistrée sans rapport/)).toBeVisible();
});

test("contrôle face à une offre : lisible à trois largeurs, sans défaut d'accessibilité", async ({ page, backend }) => {
  profile(backend);
  const id = seed(backend);
  await createCv(page);
  const ats = page.getByRole("region", { name: "Contrôle ATS" });
  await ats.getByLabel("Comparer à l'offre").selectOption(id);
  await expect(ats.getByRole("list", { name: "Manques réels" })).toBeVisible();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations, `largeur ${width}`).toEqual([]);
  }
});

test("terme écrit sans preuve signalé ; offre illisible : message, et le reste du contrôle fonctionne", async ({ page, backend }) => {
  profile(backend);
  // Pratique professionnelle déclarée, sans rien qui la montre.
  Object.assign(backend.skills.find((s) => s.id === SKILL) as object, { masteryStatus: "professional" });
  const id = seed(backend, "Analyste risques", [req("Analyse de risques")]);
  await createCv(page);
  const ats = page.getByRole("region", { name: "Contrôle ATS" });
  await ats.getByLabel("Comparer à l'offre").selectOption(id);
  await expect(ats.getByRole("list", { name: "Écrits sur ce CV sans preuve dans votre profil" })).toContainText("Analyse de risques");
  await ats.getByLabel("Comparer à l'offre").selectOption("");
  await expect(ats.getByText("Non évalués : aucune offre choisie.")).toBeVisible();

  backend.on("job_offer_review_get", IpcErrorFor({ kind: "storage" }));
  await ats.getByLabel("Comparer à l'offre").selectOption(id);
  await expect(ats.getByRole("alert")).toBeVisible();
  await expect(ats.getByLabel("Comparer à l'offre")).toHaveValue("");
  await expect(ats.getByRole("button", { name: "Relire le PDF comme un ATS" })).toBeVisible();
});
