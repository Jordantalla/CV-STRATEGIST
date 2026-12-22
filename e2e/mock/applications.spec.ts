import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { MockBackend } from "../support/mockBackend";
import { fillProfile } from "./cvHelpers";
import { expect, test } from "./setup";

/** Suivi des candidatures (§8, L24) : vue tableau, filtres, version envoyée. */
const table = (page: Page) => page.getByRole("table", { name: /Candidatures/ });
const row = (page: Page, position: string) => table(page).getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(position) }) });

function seedOffer(backend: MockBackend) {
  const input = { title: "Analyste SOC", company: "Société fictive", location: "Lyon", contractType: "internship", experienceLevel: null, targetId: null, source: "text", text: "Texte fictif" };
  return (backend.handlerOf("job_offer_create")?.({ input }) as { id: string }).id;
}
function seedApplication(backend: MockBackend, input: Record<string, unknown>) {
  return backend.handlerOf("application_create")?.({ input: { status: "sent", ...input } }) as { id: string };
}

test("créer depuis une offre, suivre le statut et la relance, puis supprimer", async ({ page, backend }) => {
  seedOffer(backend);
  await page.goto("/#/candidatures");
  await expect(page.getByRole("heading", { level: 1, name: "Candidatures" })).toBeVisible();
  await expect(page.getByText("Aucune candidature pour l'instant.")).toBeVisible();

  await page.getByRole("button", { name: "Ajouter une candidature" }).click();
  const form = page.getByRole("region", { name: "Nouvelle candidature" });
  await expect(form.getByLabel("Offre liée")).toBeFocused();
  await form.getByLabel("Entreprise").fill("Nom saisi");
  await form.getByLabel("Offre liée").selectOption({ label: "Analyste SOC — Société fictive" });
  // Les champs vides sont complétés ; ce qui a été saisi reste.
  await expect(form.getByLabel("Entreprise")).toHaveValue("Nom saisi");
  await expect(form.getByLabel("Poste")).toHaveValue("Analyste SOC");
  await expect(form.getByLabel("Lieu")).toHaveValue("Lyon");
  await form.getByLabel("Entreprise").fill("Société fictive");
  await form.getByLabel("Lien de l'offre").fill("javascript:alert(1)");
  await form.getByLabel("Statut").selectOption({ label: "Envoyée" });
  await form.getByLabel("Date de candidature").fill("2026-12-01");
  await form.getByLabel("Date de relance").fill("2026-01-05");
  await form.getByLabel("Lettre de motivation").fill("Madame, Monsieur,\nLettre fictive.");
  await form.getByRole("button", { name: "Enregistrer la candidature" }).click();
  await expect(form.getByText(/Le lien de l'offre doit être une adresse web complète/)).toBeVisible();
  await expect(form.getByLabel("Lien de l'offre")).toBeFocused();
  await form.getByLabel("Lien de l'offre").fill("https://exemple.fr/offres/42");
  await form.getByRole("button", { name: "Enregistrer la candidature" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Candidature enregistrée." })).toBeVisible();
  const r = row(page, "Analyste SOC");
  await expect(r).toContainText("Envoyée");
  await expect(r).toContainText("1 décembre 2026");
  await expect(r).toContainText("5 janvier 2026, dépassée");
  await r.getByText("Détails").click();
  await expect(r.getByRole("link", { name: "Analyste SOC" })).toHaveAttribute("href", /#\/offres\//);
  await expect(r).toContainText("https://exemple.fr/offres/42");
  await expect(r).toContainText("CV envoyé");
  await expect(r).toContainText("Non indiqué");

  // Changement de statut : inscrit dans l'historique ; une candidature close n'a plus de relance à faire.
  await r.getByRole("button", { name: "Modifier la candidature Analyste SOC — Société fictive" }).click();
  const edit = page.getByRole("region", { name: /^Modifier la candidature/ });
  await edit.getByLabel("Statut").selectOption({ label: "Refusée" });
  await edit.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(r).toContainText("Refusée");
  await expect(r).toContainText("(candidature close)");
  await expect(r.getByRole("button", { name: "Modifier la candidature Analyste SOC — Société fictive" })).toBeFocused();
  // Les détails restent ouverts après l'enregistrement.
  await expect(r.getByRole("listitem")).toHaveCount(2);
  await expect(r.getByRole("listitem").nth(1)).toContainText("Refusée");

  await r.getByRole("button", { name: /^Supprimer la candidature/ }).click();
  const dialog = page.getByRole("dialog", { name: "Supprimer cette candidature ?" });
  await expect(dialog).toContainText("L'offre et le CV envoyé ne changent pas");
  await dialog.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucune candidature pour l'instant.")).toBeVisible();
  expect(backend.applications).toHaveLength(0);
});

test("filtres par entreprise, poste, statut et date", async ({ page, backend }) => {
  seedApplication(backend, { company: "Société Générale fictive", position: "Analyste SOC", appliedOn: "2026-12-01" });
  seedApplication(backend, { company: "Autre entreprise", position: "Auditeur GRC", status: "interview", appliedOn: "2026-12-15" });
  seedApplication(backend, { company: "Sans date", position: "Technicien", status: "to_prepare" });
  await page.goto("/#/candidatures");
  const filters = page.getByRole("search", { name: "Filtrer les candidatures" });
  await expect(page.getByText("3 candidatures.")).toBeVisible();
  await filters.getByLabel("Entreprise").fill("societe generale");
  await expect(page.getByText("1 candidature sur 3, d'après les filtres.")).toBeVisible();
  await expect(row(page, "Analyste SOC")).toBeVisible();
  await filters.getByRole("button", { name: "Effacer les filtres" }).click();
  await filters.getByLabel("Statut").selectOption({ label: "Entretien" });
  await expect(table(page).getByRole("rowheader")).toHaveText([/Auditeur GRC/]);
  await filters.getByLabel("Statut").selectOption({ label: "Tous" });
  await filters.getByLabel("Envoyée à partir du").fill("2026-12-02");
  await expect(table(page).getByRole("rowheader")).toHaveText([/Auditeur GRC/]);
  await filters.getByLabel("Poste").fill("soc");
  await expect(page.getByText("0 candidature sur 3, d'après les filtres.")).toBeVisible();
  await expect(table(page)).toHaveCount(0);
});

test("CV envoyé : une version figée, ouverte telle quelle ; son nom reste si elle est supprimée", async ({ page, backend }) => {
  fillProfile(backend);
  const cv = backend.handlerOf("cv_create")?.({ input: { title: "CV SOC", targetId: null, start: "empty" } }) as { id: string };
  const render = {
    lang: "fr",
    template: "modern",
    person: { name: "Camille Exemple", headline: null, contacts: [] },
    layout: { fontSize: 10.5, marginMm: 18, accent: "#1f4e79", maxPages: 2, bodyFont: "serif", spacing: "airy" },
    sections: [],
  };
  const version = backend.handlerOf("cv_version_create")?.({ cvId: cv.id, input: { label: "Envoyée à Société fictive", render, report: null } }) as { id: string };
  seedApplication(backend, { company: "Société fictive", position: "Analyste SOC" });
  await page.goto("/#/candidatures");
  await page.getByRole("button", { name: /^Modifier la candidature/ }).click();
  await page.getByLabel("CV envoyé").selectOption(version.id);
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  const r = row(page, "Analyste SOC");
  await r.getByText("Détails").click();
  const link = r.getByRole("link", { name: "CV SOC — Envoyée à Société fictive" });
  await expect(link).toHaveAttribute("href", `#/cv/${cv.id}/versions/${version.id}`);
  await link.click();
  await expect(page.getByText(/Version « Envoyée à Société fictive » du .* : contenu figé/)).toBeVisible();

  backend.handlerOf("cv_version_delete")?.({ id: version.id });
  await page.reload();
  await expect(page.getByText("La version demandée n'existe plus")).toBeVisible();
  // Rust détache la version supprimée (ON DELETE SET NULL) ; on reproduit ce détachement.
  Object.assign(backend.applications[0] ?? {}, { cvVersionId: null, cvId: null });
  await page.goto("/#/candidatures");
  await row(page, "Analyste SOC").getByText("Détails").click();
  await expect(row(page, "Analyste SOC")).toContainText("CV SOC — Envoyée à Société fictive (version supprimée)");
});

test("trois largeurs : pas de débordement, aucune violation d'accessibilité", async ({ page, backend }) => {
  seedOffer(backend);
  seedApplication(backend, { company: "Une entreprise au nom particulièrement long pour l'essai", position: "Analyste SOC", appliedOn: "2026-12-01", followUpOn: "2026-01-05" });
  await page.goto("/#/candidatures");
  await row(page, "Analyste SOC").getByText("Détails").click();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations, `largeur ${width}`).toEqual([]);
  }
  await page.getByRole("button", { name: "Ajouter une candidature" }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations, "formulaire").toEqual([]);
});
