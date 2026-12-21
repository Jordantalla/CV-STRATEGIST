import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { createCv, fillProfile, ITEM_A, JOB, SKILL } from "./cvHelpers";
import { expect, IpcErrorFor, section, test } from "./setup";

const INFO = { company: "Société <b>fictive</b>", location: null, contractType: null, experienceLevel: null };
const TEXT = "Profil\nTexte fictif";
const req = (category: string, label: string, importance: string) => ({ category, label, importance, origin: "rule", quote: null });

function seed(backend: MockBackend, requirements = [req("tool", "Splunk", "mandatory"), req("tool", "Excel", "mandatory"), req("tool", "Jira", "desired")]) {
  fillProfile(backend);
  const job = backend.experiences.find((e) => e.id === JOB) as { items: Array<{ id: string; text: string }> };
  for (const i of job.items) if (i.id === ITEM_A) i.text = "Suivi des alertes dans Splunk";
  const skill = backend.skills.find((s) => s.id === SKILL) as Record<string, unknown>;
  backend.skills.push({ ...skill, id: "0193f000-0000-7000-9000-0000000000a2", name: "Excel", masteryStatus: "professional", evidence: [{ sourceType: "experience", sourceId: JOB }] });
  const offer = backend.handlerOf("job_offer_create")?.({ input: { ...INFO, title: "Analyste SOC (H/F)", targetId: null, source: "text", text: TEXT } }) as { id: string };
  if (requirements.length > 0) backend.handlerOf("job_offer_review_save")?.({ id: offer.id, input: { ...INFO, text: TEXT, requirements } });
  return offer.id;
}
type Created = { offerId: string; input: { title: string; texts: { headline: unknown }; sections: Array<{ kind: string; entries: Array<{ sourceId: string }> }> } } | undefined;
const created = (backend: MockBackend) => backend.callsOf("cv_create_for_offer").at(-1) as Created;

test("propositions justifiées, acceptées ou refusées ; comparaison ; CV créé avec ce qui est retenu", async ({ page, backend }) => {
  const id = seed(backend);
  await page.goto(`/#/offres/${id}/correspondance`);
  await page.getByRole("link", { name: "Préparer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Préparer un CV : Analyste SOC (H/F)" })).toBeFocused();
  await expect(section(page, "Ce que ce CV ne montrera pas")).toContainText("Demandé par l'offre, absent de votre profil : Jira.");

  const title = page.getByRole("group", { name: "Afficher « Analyste SOC » sous votre nom" });
  await expect(title).toContainText("Attention : Aucune de vos expériences ne porte ce titre.");
  const lighten = page.getByRole("group", { name: "Retirer « Analyse de risques » de Compétences" });
  await expect(lighten).toContainText("Aucun lien reconnu avec les exigences vérifiées.");
  await expect(page.getByRole("group", { name: /Retirer « Technicien support/ })).toHaveCount(0);

  // Rien n'est accepté d'avance.
  const compare = section(page, "Comparer");
  await expect(compare.getByText("Identique au point de départ.")).toHaveCount(1);
  await title.getByRole("radio", { name: "Accepter" }).check();
  await lighten.getByRole("radio", { name: "Refuser" }).check();
  await expect(page.getByRole("status").filter({ hasText: "1 acceptée, 1 refusée" })).toContainText("Une proposition sans réponse n'est pas appliquée.");
  await expect(compare.getByText("Analyste SOC (modifié)")).toHaveCount(2);
  await expect(compare.getByText(/^Retiré :/)).toHaveCount(1);

  await page.getByRole("button", { name: "Créer ce CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV Analyste SOC — Société <b>fictive</b>" })).toBeVisible();
  await expect(page.getByText("CV préparé pour l'offre")).toContainText("Analyste SOC (H/F)");
  const sent = created(backend);
  expect(sent?.offerId).toBe(id);
  expect(sent?.input.texts.headline).toEqual({ text: "Analyste SOC", base: "Analyste GRC junior" });
  expect(sent?.input.sections.find((s) => s.kind === "skills")?.entries).toHaveLength(2);
  expect(backend.callsOf("profile_save")).toHaveLength(0);
  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await expect(page.getByText(/Offre : Analyste SOC \(H\/F\)/)).toBeVisible();
});

test("partir d'un CV existant : ajouts prouvés seulement, original intact ; échec de création sans perte", async ({ page, backend }) => {
  const id = seed(backend);
  await createCv(page, "Un CV vide");
  await page.goto(`/#/offres/${id}/cv`);
  await page.getByLabel("Partir de").selectOption({ label: "CV Analyste GRC — Stage" });
  const add = page.getByRole("list", { name: "Ajouter depuis votre profil" });
  await expect(add.getByRole("group")).toHaveCount(2);
  await expect(add.getByRole("group", { name: "Ajouter « Excel » dans Compétences" })).toContainText("Répond à : Excel (directe).");
  await page.getByRole("button", { name: "Tout accepter : Ajouter depuis votre profil" }).click();
  await expect(section(page, "Comparer").getByText("(ajouté)")).toHaveCount(4);

  // Quitter la page fait confirmer : les réponses seraient perdues.
  await page.getByRole("link", { name: "Correspondance avec mon profil" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Rester/ }).click();

  backend.on("cv_create_for_offer", IpcErrorFor({ kind: "storage" }));
  await page.getByRole("button", { name: "Créer ce CV" }).click();
  await expect(section(page, "Créer le CV").getByRole("alert")).toBeVisible();
  await expect(add.getByRole("radio", { name: "Accepter" }).first()).toBeChecked();
  expect(created(backend)?.input.sections.find((s) => s.kind === "experience")?.entries.map((e) => e.sourceId)).toEqual([JOB]);
  expect(backend.callsOf("cv_save")).toHaveLength(0);
});

test("offre sans exigence vérifiée ou introuvable : expliqué", async ({ page, backend }) => {
  const id = seed(backend, []);
  await page.goto(`/#/offres/${id}/cv`);
  await expect(page.getByText("Les propositions partent des exigences vérifiées, et cette offre n'en a pas.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Vérifier les exigences" })).toBeVisible();
  await page.goto("/#/offres/0193f000-0000-7000-8000-00000000dead/cv");
  await expect(page.getByRole("heading", { level: 1, name: "Offre introuvable" })).toBeVisible();
});

test("lisible à trois largeurs, sans défaut d'accessibilité ni double défilement", async ({ page, backend }) => {
  const id = seed(backend);
  backend.skills.push({ ...(backend.skills[0] as Record<string, unknown>), id: "0193f000-0000-7000-9000-0000000000a3", name: "m".repeat(80) });
  await page.goto(`/#/offres/${id}/cv`);
  await expect(page.getByRole("heading", { level: 2, name: "Comparer" })).toBeVisible();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.getByRole("main").evaluate((el) => el.scrollWidth - el.clientWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `une seule barre, largeur ${width}`).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => v.id), `largeur ${width}`).toEqual([]);
  }
});
