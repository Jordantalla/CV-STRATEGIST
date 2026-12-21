import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { createCv, fillProfile, ITEM_A, rubric } from "./cvHelpers";
import { expect, section, test } from "./setup";

type Render = { person: { headline: string | null }; sections: Array<{ title: string; text?: string; entries?: Array<{ bullets: string[] }> }> };
const preview = (backend: MockBackend) => (backend.callsOf("cv_preview").at(-1) as { data: Render } | undefined)?.data;
const saved = (backend: MockBackend) =>
  (backend.callsOf("cv_save").at(-1) as { input: { texts: unknown; sections: Array<{ kind: string; entries: Array<{ itemTexts: unknown[] }> }> } } | undefined)?.input;

test("adapter l'intitulé, la présentation et une mission pour un seul CV, puis revenir au profil", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);

  const headline = section(page, "Intitulé sous votre nom");
  await expect(headline).toContainText("Analyste GRC junior");
  await headline.getByRole("button", { name: "Adapter pour ce CV : Intitulé" }).click();
  const field = headline.getByRole("textbox", { name: "Intitulé — texte de ce CV" });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Analyste GRC junior");
  await field.fill("Analyste conformité");
  await expect(headline).toContainText("Dans votre profil : « Analyste GRC junior »");

  const summary = rubric(page, "Présentation");
  await summary.getByRole("button", { name: "Adapter pour ce CV : Présentation" }).click();
  await summary.getByRole("textbox", { name: "Présentation — texte de ce CV" }).fill("Présentation pour ce poste.");

  const exp = rubric(page, "Expériences");
  await exp.getByText("Éléments affichés : 2 sur 2").click();
  await exp.getByRole("button", { name: "Adapter pour ce CV : Mission fictive A" }).click();
  await exp.getByRole("textbox", { name: "Mission fictive A — texte de ce CV" }).fill("Mission <b>reformulée</b>");
  await expect(exp.getByText("Éléments affichés : 2 sur 2 · 1 texte propre à ce CV")).toBeVisible();

  await expect.poll(() => preview(backend)?.person.headline).toBe("Analyste conformité");
  await expect.poll(() => preview(backend)?.sections[1]?.entries?.[0]?.bullets).toEqual(["Mission <b>reformulée</b>", "Résultat fictif B"]);
  expect(preview(backend)?.sections[0]?.text).toBe("Présentation pour ce poste.");
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  expect(saved(backend)?.texts).toEqual({
    headline: { text: "Analyste conformité", base: "Analyste GRC junior" },
    summary: { text: "Présentation pour ce poste.", base: "Présentation fictive." },
  });
  // Le profil n'est jamais écrit depuis un CV.
  expect(backend.callsOf("profile_save")).toHaveLength(0);
  expect(backend.callsOf("experience_update")).toHaveLength(0);

  // Relu après rechargement, puis retour au profil.
  await page.reload();
  await expect(field).toHaveValue("Analyste conformité");
  await headline.getByRole("button", { name: "Revenir au texte du profil : Intitulé" }).click();
  await expect(headline.getByRole("button", { name: "Adapter pour ce CV : Intitulé" })).toBeFocused();
  await expect.poll(() => preview(backend)?.person.headline).toBe("Analyste GRC junior");
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(field).toHaveValue("Analyste conformité");
});

test("un texte vide est signalé et non enregistré ; masquer l'élément débloque", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const exp = rubric(page, "Expériences");
  await exp.getByText("Éléments affichés : 2 sur 2").click();
  await exp.getByRole("button", { name: "Adapter pour ce CV : Mission fictive A" }).click();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  const before = backend.callsOf("cv_save").length;
  await exp.getByRole("textbox", { name: /texte de ce CV/ }).fill("  ");
  await expect(exp.getByText("Écrivez un texte, ou revenez à celui du profil.")).toBeVisible();
  await expect(page.getByText("Non enregistré : corrigez les champs signalés.")).toBeVisible();
  expect(backend.callsOf("cv_save")).toHaveLength(before);
  await exp.getByRole("checkbox", { name: "Mission fictive A" }).uncheck();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  expect(saved(backend)?.sections.find((s) => s.kind === "experience")?.entries[0]?.itemTexts).toEqual([]);
});

test("profil modifié depuis : signalé, l'utilisateur garde son texte ou reprend celui du profil ; versions et largeurs", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const headline = section(page, "Intitulé sous votre nom");
  await headline.getByRole("button", { name: /Adapter pour ce CV/ }).click();
  await headline.getByRole("textbox").fill("Analyste conformité");
  const exp = rubric(page, "Expériences");
  await exp.getByText(/Éléments affichés/).click();
  await exp.getByRole("button", { name: "Adapter pour ce CV : Mission fictive A" }).click();
  await exp.getByRole("textbox", { name: /texte de ce CV/ }).fill("m".repeat(500));
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  const versions = section(page, "Versions enregistrées");
  await versions.getByLabel("Nom de la version").fill("Envoyée");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByRole("listitem")).toHaveCount(1);

  backend.profile = { ...backend.profile, headline: "Analyste GRC confirmé" };
  const items = backend.experiences[0]?.items as Array<{ id: string; text: string }>;
  for (const i of items) if (i.id === ITEM_A) i.text = "Mission corrigée";
  await page.reload();
  await expect(page.getByText("Votre profil a changé depuis que vous avez écrit certains textes de ce CV : intitulé, un élément de « Technicien support ».")).toBeVisible();
  await expect(headline).toContainText("Il disait : « Analyste GRC junior »");
  await expect.poll(() => preview(backend)?.person.headline).toBe("Analyste conformité");

  await exp.getByText(/Éléments affichés/).click();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 800 });
    const main = page.getByRole("main");
    expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `une seule barre, largeur ${width}`).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => v.id), `largeur ${width}`).toEqual([]);
  }

  await headline.getByRole("button", { name: "Garder mon texte : Intitulé" }).click();
  await expect(headline.getByRole("textbox")).toBeFocused();
  await exp.getByRole("button", { name: "Revenir au texte du profil : Mission corrigée" }).click();
  await expect(page.getByText(/Votre profil a changé depuis/)).toHaveCount(0);

  await versions.getByRole("button", { name: "Restaurer la version Envoyée" }).click();
  await expect(page.getByText(/sauf les textes propres à ce CV/).first()).toBeVisible();
  await expect(headline.getByRole("textbox")).toHaveValue("Analyste conformité");
});
