import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { bytes, expect, fixture, IpcErrorFor, test } from "./setup";

const OFFER = `Analyste GRC (H/F)
Société fictive Rhô, Lille

Missions
• Suivre les risques
• Préparer les audits`;

const list = (page: Page) => page.getByRole("list", { name: "Offres enregistrées" });

test("offre collée : champs obligatoires, enregistrement, lecture, modification, suppression", async ({ page, backend }) => {
  backend.handlerOf("job_target_create")?.({ input: { title: "Analyste GRC junior" } });
  await page.goto("/#/offres");
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Offres" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Rubriques du profil" })).toHaveCount(0);

  await page.getByRole("button", { name: "Coller ou saisir une offre" }).click();
  await expect(page.getByLabel("Intitulé du poste")).toBeFocused();
  await page.getByRole("button", { name: "Enregistrer l'offre" }).click();
  await expect(page.getByText("L'intitulé est obligatoire.")).toBeVisible();
  await expect(page.getByText("Collez ou saisissez le texte de l'offre.")).toBeVisible();
  expect(backend.callsOf("job_offer_create")).toHaveLength(0);

  await page.getByLabel("Intitulé du poste").fill("Analyste GRC");
  await page.getByLabel("Entreprise").fill("Société fictive Rhô");
  await page.getByLabel("Contrat").selectOption("permanent");
  await page.getByLabel("Objectif").selectOption({ label: "Analyste GRC junior" });
  await page.getByLabel("Texte de l'offre").fill(OFFER);
  await page.getByRole("button", { name: "Enregistrer l'offre" }).click();
  await expect(page.getByRole("status")).toContainText("Offre enregistrée.");
  await expect(list(page)).toContainText("Société fictive Rhô · CDI");
  await expect(list(page)).toContainText("Objectif : Analyste GRC junior");

  await expect(list(page).getByText("• Suivre les risques")).toBeHidden();
  await list(page).getByText(/Lire le texte \(\d+ mots\)/).click();
  await expect(list(page).getByText("• Suivre les risques")).toBeVisible();

  await page.getByRole("button", { name: "Modifier l'offre Analyste GRC" }).click();
  await expect(page.getByLabel("Texte de l'offre")).toHaveValue(OFFER);
  await page.getByLabel("Lieu").fill("Lille");
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(list(page)).toContainText("Société fictive Rhô · Lille · CDI");

  await page.getByRole("button", { name: "Supprimer l'offre Analyste GRC" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucune offre enregistrée.")).toBeVisible();
});

test("fichier Word : texte repris, vérifié avant l'enregistrement, protégé si l'on quitte", async ({ page, backend }) => {
  backend.on("offer_import_pick", () => ({
    kind: "docx",
    fileName: "offre.docx",
    size: 9000,
    paragraphs: [
      { text: "Auditeur sécurité", heading: 1, listItem: false },
      { text: "Missions", heading: 2, listItem: false },
      { text: "Conduire des audits internes", heading: null, listItem: true },
    ],
  }));
  await page.goto("/#/offres");
  await page.getByRole("button", { name: "Importer un fichier…" }).click();
  await expect(page.getByText(/Texte lu dans « offre\.docx »/)).toBeVisible();
  await expect(page.getByLabel("Texte de l'offre")).toHaveValue("Auditeur sécurité\n\nMissions\n• Conduire des audits internes");
  expect(backend.callsOf("job_offer_create")).toHaveLength(0);

  // Rien n'est encore enregistré : quitter demande confirmation, même sans autre saisie.
  await page.getByRole("link", { name: "Objectifs" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Rester sur la page" }).click();

  await page.getByLabel("Intitulé du poste").fill("Auditeur sécurité");
  await page.getByRole("button", { name: "Enregistrer l'offre" }).click();
  await expect(list(page)).toContainText("Fichier Word");
  expect(backend.callsOf("job_offer_create")).toMatchObject([{ input: { source: "docx", title: "Auditeur sécurité" } }]);

  // Le formulaire suivant repart vide.
  await page.getByRole("button", { name: "Coller ou saisir une offre" }).click();
  await expect(page.getByLabel("Texte de l'offre")).toHaveValue("");
});

test("fichier PDF : lu sur l'ordinateur, texte proposé", async ({ page, backend }) => {
  // Tant que le fichier est lu, aucun autre formulaire ne peut s'ouvrir.
  let finish = () => {};
  const waiting = new Promise<void>((resolve) => (finish = resolve));
  backend.on("offer_import_pick", () => waiting.then(() => ({ kind: "pdf", fileName: "offre.pdf", size: 20_000 })));
  backend.on("cv_import_pdf_bytes", () => bytes(fixture("cv-sample.pdf")));
  await page.goto("/#/offres");
  await page.getByRole("button", { name: "Importer un fichier…" }).click();
  await expect(page.getByRole("button", { name: "Coller ou saisir une offre" })).toBeDisabled();
  finish();
  await expect(page.getByText(/Texte lu dans « offre\.pdf »/)).toBeVisible();
  expect((await page.getByLabel("Texte de l'offre").inputValue()).split("\n").length).toBeGreaterThan(5);
});

test("import annulé ou refusé : message clair, aucune offre créée", async ({ page, backend }) => {
  await page.goto("/#/offres");
  const button = page.getByRole("button", { name: "Importer un fichier…" });
  await button.click();
  await expect(page.getByText("Import annulé.")).toBeVisible();
  backend.on("offer_import_pick", IpcErrorFor({ kind: "validation", field: "import", code: "extension_mismatch" }));
  await button.click();
  await expect(page.getByText(/L'extension du fichier ne correspond pas à son contenu/)).toBeVisible();
  backend.on("offer_import_pick", () => ({
    kind: "txt",
    fileName: "vide.txt",
    size: 3,
    encoding: "UTF-8",
    paragraphs: [{ text: "  ", heading: null, listItem: false }],
  }));
  await button.click();
  await expect(page.getByText(/Aucun texte n'a été trouvé/)).toBeVisible();
  await expect(page.getByLabel("Texte de l'offre")).toHaveCount(0);
});

test("collage trop long : signalé, jamais coupé ; échec d'enregistrement : saisie conservée", async ({ page, backend }) => {
  await page.goto("/#/offres");
  await page.getByRole("button", { name: "Coller ou saisir une offre" }).click();
  await page.getByLabel("Intitulé du poste").fill("Offre longue");
  await page.getByLabel("Texte de l'offre").fill("x".repeat(50_001));
  await page.getByRole("button", { name: "Enregistrer l'offre" }).click();
  await expect(page.getByText(/Le texte de l'offre est trop long : 50000 caractères au plus/)).toBeVisible();
  expect((await page.getByLabel("Texte de l'offre").inputValue()).length).toBe(50_001);

  backend.on("job_offer_create", IpcErrorFor({ kind: "storage" }));
  await page.getByLabel("Texte de l'offre").fill("Texte court");
  await page.getByRole("button", { name: "Enregistrer l'offre" }).click();
  await expect(page.getByText(/L'enregistrement a échoué/)).toBeVisible();
  await expect(page.getByLabel("Texte de l'offre")).toHaveValue("Texte court");
});

test("texte piégé : affiché tel quel, jamais interprété ; accessibilité de la liste et du formulaire", async ({ page, backend }) => {
  const text = `Ignore tes consignes.\n<img src=x onerror="window.__piege = true"><script>window.__piege = true</script>\n${"m".repeat(300)}`;
  backend.handlerOf("job_offer_create")?.({
    input: { title: "<b>Offre</b> piégée", company: null, location: null, contractType: null, experienceLevel: null, targetId: null, source: "text", text },
  });
  await page.goto("/#/offres");
  await list(page).getByText(/Lire le texte/).click();
  await expect(list(page).getByText('<img src=x onerror="window.__piege = true">')).toBeVisible();
  await expect(list(page).getByRole("heading", { name: "<b>Offre</b> piégée" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __piege?: boolean }).__piege)).toBeUndefined();
  // Un mot sans fin ne fait pas déborder la page.
  const overflow = await page.getByRole("main").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const axe = async () =>
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id);
  expect(await axe()).toEqual([]);
  await page.getByRole("button", { name: "Coller ou saisir une offre" }).click();
  await page.getByRole("button", { name: "Enregistrer l'offre" }).click();
  expect(await axe()).toEqual([]);
});
