import AxeBuilder from "@axe-core/playwright";
import type { MockBackend } from "../support/mockBackend";
import { createCv, fillProfile, rubric } from "./cvHelpers";
import { expect, test } from "./setup";

type Render = { lang: string; sections: Array<{ title: string; entries?: Array<{ title: string; period: string }> }> };
const preview = (backend: MockBackend) => (backend.callsOf("cv_preview").at(-1) as { data: Render } | undefined)?.data;
type Saved = { language: string; sections: Array<{ kind: string; title: string; entries: Array<{ titleText: unknown }> }> };
const saved = (backend: MockBackend) => (backend.callsOf("cv_save").at(-1) as { input: Saved } | undefined)?.input;

test("passer un CV en anglais : titres par défaut traduits, intitulés écrits pour ce CV, profil intact", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const lang = page.getByRole("group", { name: "Langue du CV" });
  await expect(lang.getByRole("radio", { name: "Français" })).toBeChecked();
  await lang.getByRole("radio", { name: "Anglais" }).check();

  await expect.poll(() => preview(backend)?.lang).toBe("en");
  expect(preview(backend)?.sections.map((s) => s.title)).toContain("Professional Experience");
  await expect(page.getByText(/Textes encore repris du profil, donc dans sa langue : l'intitulé sous votre nom, la présentation, \d+ intitulés d'entrées/)).toBeVisible();

  const exp = rubric(page, "Expériences");
  await exp.getByRole("button", { name: "Adapter pour ce CV : Intitulé (Technicien support — Société fictive)" }).click();
  await exp.getByRole("textbox", { name: "Intitulé (Technicien support — Société fictive) — texte de ce CV" }).fill("IT Support Technician");
  await expect.poll(() => preview(backend)?.sections.find((s) => s.title === "Professional Experience")?.entries?.[0]?.title).toBe("IT Support Technician");

  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  const input = saved(backend);
  expect(input?.language).toBe("en");
  expect(input?.sections.find((s) => s.kind === "experience")?.entries[0]?.titleText).toEqual({ text: "IT Support Technician", base: "Technicien support" });
  expect(backend.callsOf("experience_update")).toHaveLength(0);

  // Retour au français : les titres par défaut reviennent ; l'intitulé écrit reste et reste modifiable.
  await page.getByRole("group", { name: "Langue du CV" }).getByRole("radio", { name: "Français" }).check();
  await expect.poll(() => preview(backend)?.lang).toBe("fr");
  expect(preview(backend)?.sections.map((s) => s.title)).toContain("Expérience professionnelle");
  await expect(exp.getByRole("textbox", { name: "Intitulé (Technicien support — Société fictive) — texte de ce CV" })).toHaveValue("IT Support Technician");

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test("les quatre nouveaux modèles sont proposés et rangent les rubriques dans leur ordre", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/cv");
  for (const name of ["Technique / Ingénierie", "Management / GRC", "Expérience confirmée", "International"])
    await expect(page.getByRole("radio", { name, exact: true })).toBeVisible();
  await page.getByLabel("Titre du CV").fill("CV technique");
  await page.getByRole("radio", { name: "Technique / Ingénierie", exact: true }).check();
  await page.getByRole("radio", { name: /Tout le profil/ }).check();
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV technique" })).toBeVisible();
  const sections = backend.cvs[0]?.sections as Array<{ kind: string }>;
  expect(sections.map((s) => s.kind)).toEqual(["summary", "skills", "experience", "projects", "certifications", "education", "languages"]);
  await expect.poll(() => (backend.callsOf("cv_preview").at(-1) as { data: { template?: string } } | undefined)?.data.template).toBe("technical");
});
