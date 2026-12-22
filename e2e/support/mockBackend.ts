/**
 * Faux processus natif pour les tests de l'interface : remplace
 * `window.__TAURI_INTERNALS__` dans la page et répond aux commandes depuis
 * Node. Chaque test peut remplacer une commande pour simuler un état
 * (erreur, annulation, données particulières).
 */
import type { Page } from "@playwright/test";

export type Payload = { kind: string; field?: string; code?: string };

const STAMP = { createdAt: "2026-12-16T10:00:00Z", updatedAt: "2026-12-16T10:00:00Z" };

/** Expérience complète (fictive) pour préremplir le simulateur. */
export const fakeExperience = (fields: Record<string, unknown>) => ({
  kind: "job",
  organization: null,
  contractType: null,
  startDate: null,
  endDate: null,
  isCurrent: false,
  location: null,
  tools: null,
  items: [],
  ...STAMP,
  ...fields,
});

/** Projet complet (fictif) pour préremplir le simulateur. */
export const fakeProject = (fields: Record<string, unknown>) => ({
  kind: "personal",
  status: null,
  goal: null,
  context: null,
  description: null,
  technologies: null,
  contributions: null,
  results: null,
  repoUrl: null,
  demoUrl: null,
  ...STAMP,
  ...fields,
});

/** Erreur renvoyée par une commande, au format de `AppError` côté Rust. */
export class IpcError {
  constructor(readonly payload: Payload) {}
}

export const bytes = (data: Uint8Array) => ({ __base64: Buffer.from(data).toString("base64") });

type Handler = (args: Record<string, unknown>) => unknown;

/** Octets envoyés en binaire brut par l'interface (résumé transmis par la page). */
export interface RawBytes {
  __bytesLength: number;
  __head: number[];
  /** En-têtes de la requête (nom de fichier proposé pour un .docx). */
  __headers?: Record<string, string>;
}

const SVG_PAGE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 595 842" width="595pt" height="842pt"><rect width="595" height="842" fill="#fff"/><text x="50" y="80" font-size="24">Aperçu simulé</text></svg>';

export class MockBackend {
  readonly calls: Array<{ cmd: string; args: unknown }> = [];
  private handlers = new Map<string, Handler>();
  private jobTargets: Array<Record<string, unknown>> = [];
  /** Profil simulé : normalisation identique au processus natif (espaces, https://). */
  profile: Record<string, unknown> = MockBackend.emptyProfile();
  educations: Array<Record<string, unknown>> = [];
  experiences: Array<Record<string, unknown>> = [];
  skills: Array<Record<string, unknown>> = [];
  certifications: Array<Record<string, unknown>> = [];
  projects: Array<Record<string, unknown>> = [];
  languages: Array<Record<string, unknown>> = [];
  offers: Array<Record<string, unknown>> = [];
  /** Candidatures (L24) : historique des statuts compris. */
  applications: Array<Record<string, unknown>> = [];
  requirements = new Map<string, Array<Record<string, unknown>>>();
  scoreWeights: Record<string, number> | null = null;
  /** Notes « à compléter » et entrées chargées depuis un profil de démonstration. */
  notes: Array<Record<string, unknown>> = [];
  demoItems = 0;
  /** CV (L6) : structure enregistrée, comme `cv_get` la renvoie. */
  cvs: Array<Record<string, unknown> & { id: string; sections: Array<Record<string, unknown>> }> = [];
  /** Pages renvoyées par le contrôle de mise en page du tableau de bord (L33). */
  layoutPages = 1;
  /** Format du dernier fichier exporté (L10). */
  lastExport: "pdf" | "docx" | null = null;
  /** Versions figées (L9) : jamais modifiées, supprimées avec leur CV. */
  versions: Array<{ id: string; cvId: string; label: string; createdAt: string; state: Record<string, unknown>; render: unknown; report: unknown }> = [];

  static emptyProfile(): Record<string, unknown> {
    const contacts = Object.fromEntries(
      ["email", "phone", "city", "country", "linkedin", "github", "portfolio", "website"].map((k) => [k, null]),
    );
    const fields = ["firstName", "lastName", "headline", "currentStatus", "field", "careerObjective", "careerSummary", "soughtPositionTypes", "mobility", "availability"];
    return { ...Object.fromEntries(fields.map((f) => [f, null])), contacts, updatedAt: null };
  }

  constructor() {
    const now = "2026-12-16T10:00:00Z";
    this.on("app_info", () => ({ name: "CV Strategist", version: "0.2.1" }));
    this.on("app_close", () => null);
    this.on("plugin:event|listen", () => 1);
    this.on("job_target_list", () => this.jobTargets);
    this.on("job_target_create", (args) => {
      const input = args.input as Record<string, unknown>;
      const title = String(input.title ?? "").trim();
      if (!title) throw new IpcError({ kind: "validation", field: "title", code: "required" });
      const item = {
        id: `0193f000-0000-7000-8000-${String(this.jobTargets.length + 1).padStart(12, "0")}`,
        title,
        sector: null,
        experienceLevel: null,
        contractType: (input.contractType as string | null | undefined) ?? null,
        location: null,
        description: null,
        createdAt: now,
        updatedAt: now,
      };
      this.jobTargets.unshift(item);
      return item;
    });
    this.on("job_target_delete", (args) => {
      this.jobTargets = this.jobTargets.filter((t) => t.id !== args.id);
      return null;
    });
    this.on("profile_get", () => this.profile);
    this.on("profile_save", (args) => {
      const input = args.input as Record<string, unknown> & { contacts: Record<string, string | null> };
      const norm = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
      const url = (v: unknown) => {
        const t = norm(v);
        return t && !/^https?:\/\//i.test(t) ? `https://${t}` : t;
      };
      const { contacts, ...rest } = input;
      this.profile = {
        ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, norm(v)])),
        contacts: Object.fromEntries(
          Object.entries(contacts).map(([k, v]) => [k, ["linkedin", "github", "portfolio", "website"].includes(k) ? url(v) : norm(v)]),
        ),
        updatedAt: "2026-12-18T09:30:00.000Z",
      };
      return this.profile;
    });
    // Formations et expériences : stockage simple, plus récentes en tête ; la validation
    // détaillée est testée côté Rust, le simulateur ne vérifie que l'essentiel.
    let seq = 0;
    const uuid = () => `0193f000-0000-7000-9000-${String(++seq).padStart(12, "0")}`;
    const clean = (input: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : v]));
    const upsert = (list: Array<Record<string, unknown>>, id: string | null, item: Record<string, unknown>) => {
      if (id === null) {
        list.unshift(item);
        return item;
      }
      const index = list.findIndex((e) => e.id === id);
      if (index < 0) throw new IpcError({ kind: "not_found" });
      list[index] = { ...item, createdAt: list[index]?.createdAt };
      return list[index];
    };
    const educationSave = (id: string | null, raw: Record<string, unknown>) => {
      const input = clean(raw);
      if (!input.institution) throw new IpcError({ kind: "validation", field: "institution", code: "required" });
      if (!input.status) throw new IpcError({ kind: "validation", field: "status", code: "required" });
      return upsert(this.educations, id, { ...input, id: id ?? uuid(), createdAt: now, updatedAt: now });
    };
    const experienceSave = (id: string | null, raw: Record<string, unknown>) => {
      const { items, ...rest } = raw as Record<string, unknown> & { items: Array<{ id?: string; kind: string; text: string }> };
      const input = clean(rest);
      if (!input.kind) throw new IpcError({ kind: "validation", field: "kind", code: "required" });
      if (!input.title) throw new IpcError({ kind: "validation", field: "title", code: "required" });
      const saved = items.map((i) => ({ id: i.id ?? uuid(), kind: i.kind, text: i.text.trim() }));
      return upsert(this.experiences, id, { ...input, items: saved, id: id ?? uuid(), createdAt: now, updatedAt: now });
    };
    this.on("education_list", () => this.educations);
    this.on("education_create", (args) => educationSave(null, args.input as Record<string, unknown>));
    this.on("education_update", (args) => educationSave(String(args.id), args.input as Record<string, unknown>));
    this.on("education_delete", (args) => {
      this.educations = this.educations.filter((e) => e.id !== args.id);
      return null;
    });
    this.on("experience_list", () => this.experiences);
    this.on("experience_create", (args) => experienceSave(null, args.input as Record<string, unknown>));
    this.on("experience_update", (args) => experienceSave(String(args.id), args.input as Record<string, unknown>));
    this.on("experience_delete", (args) => {
      this.experiences = this.experiences.filter((e) => e.id !== args.id);
      return null;
    });
    // Compétences, certifications, projets, langues (L4).
    const required = (input: Record<string, unknown>, fields: string[]) => {
      for (const field of fields) if (!input[field]) throw new IpcError({ kind: "validation", field, code: "required" });
    };
    const unique = (list: Array<Record<string, unknown>>, id: string | null, name: unknown) => {
      const key = String(name).toLowerCase();
      if (list.some((e) => e.id !== id && String(e.name).toLowerCase() === key))
        throw new IpcError({ kind: "validation", field: "name", code: "duplicate" });
    };
    const crud = (prefix: string, store: () => Array<Record<string, unknown>>, save: (id: string | null, input: Record<string, unknown>) => Record<string, unknown>) => {
      this.on(`${prefix}_list`, () => store());
      this.on(`${prefix}_create`, (args) => save(null, args.input as Record<string, unknown>));
      this.on(`${prefix}_update`, (args) => save(String(args.id), args.input as Record<string, unknown>));
      this.on(`${prefix}_delete`, (args) => {
        const list = store();
        const index = list.findIndex((e) => e.id === args.id);
        if (index < 0) throw new IpcError({ kind: "not_found" });
        list.splice(index, 1);
        return null;
      });
    };
    const CATEGORY_ORDER = ["technical", "it", "business", "organizational", "behavioral"];
    const sourceExists = (e: { sourceType: string; sourceId: string }) => {
      const lists: Record<string, Array<Record<string, unknown>>> = {
        experience: this.experiences,
        project: this.projects,
        education: this.educations,
        certification: this.certifications,
      };
      return (lists[e.sourceType] ?? []).some((x) => x.id === e.sourceId);
    };
    crud(
      "skill",
      () => {
        // Suppression d'une source : ses justificatifs disparaissent (ON DELETE CASCADE).
        for (const s of this.skills) s.evidence = (s.evidence as Array<{ sourceType: string; sourceId: string }>).filter(sourceExists);
        return this.skills.sort(
          (a, b) => CATEGORY_ORDER.indexOf(String(a.category)) - CATEGORY_ORDER.indexOf(String(b.category)) || String(a.name).localeCompare(String(b.name), "fr"),
        );
      },
      (id, raw) => {
        const { evidence, ...rest } = raw as Record<string, unknown> & { evidence: Array<{ sourceType: string; sourceId: string }> };
        const input = clean(rest);
        required(input, ["name", "category", "masteryStatus"]);
        unique(this.skills, id, input.name);
        if (!evidence.every(sourceExists)) throw new IpcError({ kind: "validation", field: "evidence", code: "invalid" });
        return upsert(this.skills, id, { ...input, evidence, id: id ?? uuid(), createdAt: now, updatedAt: now });
      },
    );
    crud(
      "certification",
      () => this.certifications,
      (id, raw) => {
        const input = clean(raw);
        required(input, ["name", "status"]);
        return upsert(this.certifications, id, { ...input, id: id ?? uuid(), createdAt: now, updatedAt: now });
      },
    );
    crud(
      "project",
      () => this.projects,
      (id, raw) => {
        const input = clean(raw);
        required(input, ["name", "kind"]);
        return upsert(this.projects, id, { ...input, id: id ?? uuid(), createdAt: now, updatedAt: now });
      },
    );
    crud(
      "language",
      () => this.languages,
      (id, raw) => {
        const input = clean(raw);
        required(input, ["name"]);
        unique(this.languages, id, input.name);
        return upsert(this.languages, id, { ...input, id: id ?? uuid(), createdAt: now, updatedAt: now });
      },
    );
    crud(
      "job_offer",
      () => this.offers,
      (id, raw) => {
        const input = clean(raw);
        required(input, ["title", "text"]);
        if (input.targetId && !this.jobTargets.some((t) => t.id === input.targetId))
          throw new IpcError({ kind: "validation", field: "targetId", code: "not_found" });
        const old = this.offers.find((o) => o.id === id);
        const review = {
          reviewedAt: old?.reviewedAt ?? null,
          reviewStale: old ? old.reviewStale === true || (old.reviewedAt !== null && old.text !== input.text) : false,
          requirementCount: old?.requirementCount ?? 0,
          mandatoryCount: old?.mandatoryCount ?? 0,
        };
        return upsert(this.offers, id, { ...input, ...review, source: old?.source ?? input.source, id: id ?? uuid(), createdAt: now, updatedAt: now });
      },
    );
    crud(
      "application",
      () => this.applications,
      (id, raw) => {
        const fields = ["location", "contractType", "offerUrl", "appliedOn", "offerId", "cvVersionId", "coverLetter", "notes", "followUpOn", "nextAction"];
        const input = { ...Object.fromEntries(fields.map((f) => [f, null])), ...clean(raw) };
        required(input, ["company", "position"]);
        if (input.offerUrl) {
          const url = URL.parse(String(input.offerUrl));
          const ok = url !== null && (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
          if (url) input.offerUrl = url.href;
          if (!ok) throw new IpcError({ kind: "validation", field: "offerUrl", code: "format" });
        }
        const old = this.applications.find((a) => a.id === id);
        const version = this.versions.find((v) => v.id === input.cvVersionId);
        if (input.cvVersionId && !version) throw new IpcError({ kind: "validation", field: "cvVersionId", code: "not_found" });
        const cvTitle = version && String(this.cvs.find((c) => c.id === version.cvId)?.title ?? "");
        const cvLabel = version ? `${cvTitle} — ${version.label}` : (old?.cvVersionId ? null : (old?.cvLabel ?? null));
        const history = [...((old?.history as unknown[]) ?? [])];
        if (old?.status !== input.status) history.push({ status: input.status, at: `2026-12-2${Math.min(9, history.length)}T09:00:00.000Z` });
        return upsert(this.applications, id, { ...input, cvLabel, cvId: version?.cvId ?? null, history, id: id ?? uuid(), createdAt: now, updatedAt: now });
      },
    );
    // Ouverture du lien : seulement par identifiant ; rien ne s'ouvre réellement dans les tests.
    this.on("application_open_url", ({ id }) => {
      const app = this.applications.find((x) => x.id === id);
      if (!app) throw new IpcError({ kind: "not_found" });
      if (!app.offerUrl) throw new IpcError({ kind: "validation", field: "offerUrl", code: "required" });
      return null;
    });
    this.on("offer_import_pick", () => ({ kind: "cancelled" }));
    // Vérification des exigences (L16).
    const offerOf = (id: unknown) => {
      const offer = this.offers.find((o) => o.id === id);
      if (!offer) throw new IpcError({ kind: "not_found" });
      return offer;
    };
    const requirementsOf = (id: unknown) => this.requirements.get(String(id)) ?? [];
    this.on("job_offer_review_get", ({ id }) => ({ offer: offerOf(id), requirements: requirementsOf(id) }));
    this.on("score_weights_get", () => this.scoreWeights);
    this.on("score_weights_save", ({ input }) => (this.scoreWeights = input as Record<string, number>));
    this.on("job_offer_review_save", ({ id, input }) => {
      const offer = offerOf(id);
      const { requirements, text, ...info } = input as { requirements: Array<Record<string, unknown>>; text: string } & Record<string, unknown>;
      if (text !== offer.text) throw new IpcError({ kind: "validation", field: "requirements", code: "text_changed" });
      this.requirements.set(String(id), requirements);
      Object.assign(offer, info, {
        reviewedAt: now,
        reviewStale: false,
        requirementCount: requirements.filter((r) => r.importance !== null).length,
        mandatoryCount: requirements.filter((r) => r.importance === "mandatory").length,
      });
      return { offer, requirements };
    });
    this.on("job_requirement_terms", () =>
      [...this.requirements.values()].flat().filter((r) => r.origin === "user" && r.category !== "mission").map(({ category, label }) => ({ category, label })),
    );
    // Profil de démonstration (L5) : le choix du fichier est simulé par chaque test.
    // Données (L13) : boîtes de dialogue annulées par défaut ; chaque test choisit la suite.
    this.on("backup_create", () => ({ saved: false, fileName: null }));
    this.on("backup_pick", () => ({ kind: "cancelled" }));
    this.on("backup_cancel", () => null);
    this.on("data_export_json", () => ({ saved: false, fileName: null }));
    this.on("demo_status", () => ({ items: this.demoItems }));
    this.on("demo_load", () => ({ outcome: "cancelled" }));
    this.on("demo_remove", () => {
      const removed = this.demoItems;
      this.demoItems = 0;
      this.notes = [];
      return { items: removed };
    });
    this.on("missing_note_list", () => this.notes);
    this.on("missing_note_delete", (args) => {
      const before = this.notes.length;
      this.notes = this.notes.filter((n) => n.id !== args.id);
      if (this.notes.length === before) throw new IpcError({ kind: "not_found" });
      return null;
    });
    // CV (L6) : mêmes règles principales que src-tauri/src/db/cv.rs.
    const LAYOUT = {
  fontSizes: [9, 9.5, 10, 10.5, 11, 11.5, 12],
  margins: [12, 15, 18, 20, 25],
  accents: ["#1f4e79", "#0e5a6b", "#1d5c45", "#7a2335", "#3b4652", "#1a1c1e"],
};
const TEMPLATES = ["ats_minimal", "modern", "junior", "technical", "management", "experienced", "international"];
    const JUNIOR_ORDER = ["summary", "education", "projects", "experience", "skills", "certifications", "languages"];
    // Ordres conseillés : identiques à `recommended_order` (db/cv.rs) et à core/cv/templates.ts.
    const ORDER: Record<string, string[]> = {
      junior: JUNIOR_ORDER,
      technical: ["summary", "skills", "experience", "projects", "certifications", "education", "languages"],
      management: ["summary", "experience", "certifications", "skills", "education", "projects", "languages"],
      experienced: ["summary", "experience", "skills", "certifications", "education", "projects", "languages"],
      international: ["summary", "experience", "education", "skills", "certifications", "languages", "projects"],
    };
    const EN_TITLES: Record<string, string> = {
      summary: "Summary",
      experience: "Professional Experience",
      education: "Education",
      projects: "Projects",
      certifications: "Certifications",
      skills: "Skills",
      languages: "Languages",
    };
    const SECTIONS: Array<[string, string]> = [
      ["summary", "Profil"],
      ["experience", "Expérience professionnelle"],
      ["education", "Formation"],
      ["projects", "Projets"],
      ["certifications", "Certifications"],
      ["skills", "Compétences"],
      ["languages", "Langues"],
    ];
    const isProject = (e: Record<string, unknown>) => e.kind === "academic_project" || e.kind === "personal_project";
    const entriesOf = (kind: string): Array<[string, unknown]> => {
      const pick = (type: string, list: Array<Record<string, unknown>>) => list.map((x): [string, unknown] => [type, x.id]);
      switch (kind) {
        case "experience":
          return pick("experience", this.experiences.filter((e) => !isProject(e)));
        case "projects":
          return [...pick("project", this.projects), ...pick("experience", this.experiences.filter(isProject))];
        case "education":
          return pick("education", this.educations);
        case "certifications":
          return pick("certification", this.certifications);
        case "skills":
          return pick("skill", this.skills);
        case "languages":
          return pick("language", this.languages);
        default:
          return [];
      }
    };
    const findCv = (id: unknown) => {
      const cv = this.cvs.find((c) => c.id === id);
      if (!cv) throw new IpcError({ kind: "not_found" });
      return cv;
    };
    const targetTitle = (id: unknown) => (this.jobTargets.find((t) => t.id === id)?.title as string | undefined) ?? null;
    this.on("cv_list", () =>
      this.cvs.map((c) => ({ id: c.id, title: c.title, targetId: c.targetId, targetTitle: targetTitle(c.targetId), offerId: (c.offer as { id: string } | null)?.id ?? null, offerTitle: (c.offer as { title: string } | null)?.title ?? null, template: c.template, language: c.language ?? "fr", createdAt: now, updatedAt: c.updatedAt })),
    );
    this.on("cv_get", (args) => findCv(args.id));
    this.on("cv_create", (args) => {
      const input = args.input as { title: string; targetId: string | null; template?: string; language?: string; start: string };
      const template = input.template ?? "ats_minimal";
      const language = input.language ?? "fr";
      if (!TEMPLATES.includes(template) || !["fr", "en"].includes(language)) throw new IpcError({ kind: "validation", field: "input", code: "invalid" });
      const order = ORDER[template] ?? SECTIONS.map(([k]) => k);
      const title = input.title.trim();
      if (!title) throw new IpcError({ kind: "validation", field: "title", code: "required" });
      let n = 0;
      const cv = {
        id: `0193f000-0000-7000-a000-${String(this.cvs.length + 1).padStart(12, "0")}`,
        title,
        offer: null as { id: string; title: string } | null,
        targetId: input.targetId,
        template,
        language,
        texts: { headline: null, summary: null },
        layout: { fontSize: 10.5, marginMm: 18, accent: "#1f4e79", bodyFont: "sans", spacing: "normal", maxPages: template === "junior" ? 1 : 2 },
        contacts: ["email", "phone", "city", "linkedin"],
        sections: [...SECTIONS].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)).map(([kind, sectionTitle]) => ({
          kind,
          title: language === "en" ? (EN_TITLES[kind] ?? sectionTitle) : sectionTitle,
          included: true,
          pageBreakBefore: false,
          entries:
            input.start === "full"
              ? entriesOf(kind).map(([sourceType, sourceId]) => ({ id: `entree-${++n}`, sourceType, sourceId, hiddenItems: [], itemTexts: [], titleText: null }))
              : [],
        })),
        createdAt: now,
        updatedAt: now,
      };
      this.cvs.unshift(cv);
      return cv;
    });
    this.on("cv_save", (args) => {
      const cv = findCv(args.id);
      const input = args.input as Record<string, unknown> & { title: string; sections: Array<Record<string, unknown> & { title: string; entries: Array<Record<string, unknown>> }> };
      if (!input.title.trim()) throw new IpcError({ kind: "validation", field: "title", code: "required" });
      if (input.sections.some((s) => !s.title.trim())) throw new IpcError({ kind: "validation", field: "sectionTitle", code: "required" });
      if (!TEMPLATES.includes(input.template as string) || !["fr", "en"].includes((input.language as string | undefined) ?? "fr"))
        throw new IpcError({ kind: "validation", field: "input", code: "invalid" });
      // Mêmes listes fermées que Rust (db/cv.rs, migration 0008).
      const layout = input.layout as { fontSize: number; marginMm: number; accent: string; bodyFont: string; spacing: string; maxPages: number };
      const layoutOk =
        LAYOUT.fontSizes.includes(layout.fontSize) &&
        LAYOUT.margins.includes(layout.marginMm) &&
        LAYOUT.accents.includes(layout.accent) &&
        ["sans", "serif"].includes(layout.bodyFont) &&
        ["compact", "normal", "airy"].includes(layout.spacing) &&
        [1, 2].includes(layout.maxPages);
      if (!layoutOk) throw new IpcError({ kind: "validation", field: "layout", code: "invalid" });
      let n = 0;
      Object.assign(cv, {
        title: input.title.trim(),
        targetId: input.targetId,
        template: input.template,
        language: input.language ?? "fr",
        layout: { ...layout },
        texts: input.texts,
        contacts: input.contacts,
        sections: input.sections.map((s) => ({ ...s, title: s.title.trim(), entries: s.entries.map((e) => ({ id: `entree-${++n}`, ...e })) })),
        updatedAt: "2026-12-18T09:30:00.000Z",
      });
      return cv;
    });
    this.on("cv_delete", (args) => {
      findCv(args.id);
      this.cvs = this.cvs.filter((c) => c.id !== args.id);
      this.versions = this.versions.filter((v) => v.cvId !== args.id);
      return null;
    });
    // État enregistrable d'un CV (forme de cv_save), comme `CvInput::from` côté Rust.
    const stateOf = (cv: Record<string, unknown> & { sections: Array<Record<string, unknown>> }) => ({
      title: cv.title,
      targetId: cv.targetId,
      template: cv.template,
      language: cv.language ?? "fr",
      layout: cv.layout,
      texts: cv.texts,
      contacts: cv.contacts,
      sections: cv.sections.map((s) => ({
        kind: s.kind,
        title: s.title,
        included: s.included,
        pageBreakBefore: s.pageBreakBefore,
        entries: (s.entries as Array<Record<string, unknown>>).map((e) => ({ sourceType: e.sourceType, sourceId: e.sourceId, hiddenItems: e.hiddenItems, itemTexts: e.itemTexts, titleText: e.titleText ?? null })),
      })),
    });
    this.on("cv_duplicate", (args) => {
      const original = findCv(args.id);
      let n = 0;
      const copy = {
        ...structuredClone(stateOf(original)),
        id: `0193f000-0000-7000-a000-${String(this.cvs.length + 101).padStart(12, "0")}`,
        title: `Copie de ${String(original.title)}`.slice(0, 120),
        offer: original.offer,
        createdAt: now,
        updatedAt: now,
      };
      copy.sections = copy.sections.map((s) => ({ ...s, entries: s.entries.map((e) => ({ id: `copie-${++n}`, ...e })) }));
      this.cvs.unshift(copy as unknown as (typeof this.cvs)[number]);
      return copy;
    });
    this.on("cv_create_for_offer", (args) => {
      const offer = this.offers.find((o) => o.id === args.offerId) as { id: string; title: string } | undefined;
      if (!offer) throw new IpcError({ kind: "not_found" });
      const input = structuredClone(args.input) as { title: string; sections: Array<{ entries: object[] }> };
      let n = 0;
      const cv = {
        ...input,
        id: `0193f000-0000-7000-a000-${String(this.cvs.length + 201).padStart(12, "0")}`,
        offer: { id: offer.id, title: offer.title },
        sections: input.sections.map((s) => ({ ...s, entries: s.entries.map((e) => ({ id: `cible-${++n}`, ...e })) })),
        createdAt: now,
        updatedAt: now,
      };
      this.cvs.unshift(cv as unknown as (typeof this.cvs)[number]);
      return cv;
    });
    const summary = ({ id, cvId, label, createdAt }: (typeof this.versions)[number]) => ({ id, cvId, label, createdAt });
    this.on("cv_version_list", (args) => {
      findCv(args.cvId);
      return this.versions.filter((v) => v.cvId === args.cvId).reverse().map(summary);
    });
    this.on("cv_version_create", (args) => {
      const cv = findCv(args.cvId);
      const input = args.input as { label: string; render: unknown; report?: unknown };
      if (!input.label.trim()) throw new IpcError({ kind: "validation", field: "label", code: "required" });
      if (input.label.trim().length > 80) throw new IpcError({ kind: "validation", field: "label", code: "too_long" });
      const v = {
        id: `0193f000-0000-7000-b000-${String(this.versions.length + 1).padStart(12, "0")}`,
        cvId: cv.id,
        label: input.label.trim(),
        createdAt: `2026-12-19T0${Math.min(9, this.versions.length)}:30:00.000Z`,
        state: structuredClone(stateOf(cv)),
        render: structuredClone(input.render),
        report: structuredClone(input.report) ?? null,
      };
      this.versions.push(v);
      return summary(v);
    });
    this.on("cv_version_get", (args) => {
      const v = this.versions.find((x) => x.id === args.id);
      if (!v) throw new IpcError({ kind: "not_found" });
      return structuredClone(v);
    });
    this.on("cv_version_delete", (args) => {
      if (!this.versions.some((x) => x.id === args.id)) throw new IpcError({ kind: "not_found" });
      this.versions = this.versions.filter((x) => x.id !== args.id);
      return null;
    });
    this.on("cv_preview", () => ({
      pages: [SVG_PAGE],
      issues: [],
      stats: { pageCount: 1, compileMs: 5, svgMs: 2 },
    }));
    // Tableau de bord (L33) : `layoutPages` pages pour chaque CV ; au-delà de la limite choisie, un débordement.
    this.on("cv_layout_check", (args) => {
      const max = (args.data as { layout: { maxPages: number } }).layout.maxPages;
      const pages = this.layoutPages;
      return { pageCount: pages, issues: pages > max ? [{ code: "overflow", page_count: pages, max_pages: max }] : [] };
    });
    // Export (L10) : la boîte de dialogue simulée accepte le nom proposé ;
    // le dernier fichier « écrit » peut ensuite être relu, ouvert ou affiché.
    this.on("cv_export_pdf", (args) => {
      this.lastExport = "pdf";
      return { saved: true, fileName: `${String(args.fileName ?? "CV")}.pdf` };
    });
    this.on("cv_save_docx", (args) => {
      this.lastExport = "docx";
      const name = (args as unknown as RawBytes).__headers?.["x-file-name"];
      return { saved: true, fileName: `${name ? decodeURIComponent(name) : "CV"}.docx` };
    });
    this.on("export_last_pdf_bytes", () => {
      if (this.lastExport !== "pdf") throw new IpcError({ kind: "not_found" });
      const read = this.handlerOf("cv_pdf_bytes");
      if (!read) throw new IpcError({ kind: "render" });
      return read({});
    });
    this.on("export_open_last", () => {
      if (!this.lastExport) throw new IpcError({ kind: "not_found" });
      return null;
    });
    this.on("export_reveal_last", () => {
      if (!this.lastExport) throw new IpcError({ kind: "not_found" });
      return null;
    });
    this.on("cv_import_pick", () => ({ kind: "cancelled" }));
    // Import validé (L11) : comme le processus natif, tout ou rien ; l'identité ne
    // remplit que les champs vides ; compétences et langues déjà présentes ignorées.
    this.on("profile_import_save", (args) => {
      const input = args.input as {
        profile: (Record<string, unknown> & { contacts: Record<string, string | null> }) | null;
        education: Array<Record<string, unknown>>;
        experiences: Array<Record<string, unknown>>;
        certifications: Array<Record<string, unknown>>;
        projects: Array<Record<string, unknown>>;
        skills: Array<Record<string, unknown>>;
        languages: Array<Record<string, unknown>>;
      };
      const snapshot = structuredClone({
        profile: this.profile,
        educations: this.educations,
        experiences: this.experiences,
        certifications: this.certifications,
        projects: this.projects,
        skills: this.skills,
        languages: this.languages,
      });
      const call = (cmd: string, value: Record<string, unknown>) => (this.handlers.get(cmd) as Handler)({ input: value });
      const result = { identityFields: 0, identityKept: 0, education: 0, experiences: 0, certifications: 0, projects: 0, skills: 0, languages: 0, skipped: [] as string[] };
      let section = "profile";
      try {
        if (input.profile) {
          const current = this.profile as Record<string, unknown> & { contacts: Record<string, string | null> };
          const merged = { ...current, contacts: { ...current.contacts } } as Record<string, unknown> & { contacts: Record<string, string | null> };
          delete merged.updatedAt;
          const fill = (target: Record<string, unknown>, key: string, value: unknown) => {
            if (typeof value !== "string" || value.trim() === "") return;
            if (typeof target[key] === "string" && (target[key] as string).trim() !== "") {
              if (target[key] !== value.trim()) result.identityKept++;
            } else {
              target[key] = value;
              result.identityFields++;
            }
          };
          const { contacts, ...text } = input.profile;
          for (const [k, v] of Object.entries(text)) fill(merged, k, v);
          for (const [k, v] of Object.entries(contacts)) fill(merged.contacts, k, v);
          if (result.identityFields > 0) call("profile_save", merged);
        }
        const exists = (list: Array<Record<string, unknown>>, name: unknown) => list.some((e) => String(e.name).toLowerCase() === String(name).trim().toLowerCase());
        for (const [key, cmd] of [["education", "education_create"], ["experiences", "experience_create"], ["certifications", "certification_create"], ["projects", "project_create"]] as const) {
          section = key;
          for (const entry of input[key]) {
            call(cmd, entry);
            result[key]++;
          }
        }
        for (const [key, cmd, store] of [["skills", "skill_create", () => this.skills], ["languages", "language_create", () => this.languages]] as const) {
          section = key;
          for (const entry of input[key]) {
            if (exists(store(), entry.name)) result.skipped.push(String(entry.name).trim());
            else {
              call(cmd, entry);
              result[key]++;
            }
          }
        }
        return result;
      } catch (error) {
        Object.assign(this, snapshot);
        if (section !== "profile" && error instanceof IpcError) throw new IpcError({ kind: "validation", field: "importEntry", code: section });
        throw error;
      }
    });
  }

  /** Définit (ou remplace) la réponse d'une commande. */
  /** Gestionnaire actuel d'une commande (pour le rétablir après l'avoir remplacé). */
  handlerOf(cmd: string): Handler | undefined {
    return this.handlers.get(cmd);
  }

  on(cmd: string, handler: Handler): this {
    this.handlers.set(cmd, handler);
    return this;
  }

  callsOf(cmd: string) {
    return this.calls.filter((c) => c.cmd === cmd).map((c) => c.args);
  }

  private handle(cmd: string, args: Record<string, unknown>) {
    this.calls.push({ cmd, args });
    const handler = this.handlers.get(cmd);
    // Une commande inconnue est une erreur du test, pas un état à afficher.
    if (!handler) throw new Error(`Commande non simulée : ${cmd}`);
    return handler(args);
  }

  async install(page: Page) {
    await page.exposeFunction("__cvIpc", async (cmd: string, args: Record<string, unknown>) => {
      try {
        return { ok: (await this.handle(cmd, args)) ?? null };
      } catch (error) {
        if (error instanceof IpcError) return { err: error.payload };
        throw error;
      }
    });
    await page.addInitScript(() => {
      type Reply = { ok?: unknown; err?: unknown };
      const w = window as unknown as Record<string, unknown> & {
        __cvIpc: (cmd: string, args: unknown) => Promise<Reply>;
      };
      w.isTauri = true;
      w.__callbacks = [];
      w.__TAURI_INTERNALS__ = {
        invoke: async (cmd: string, args: unknown, options?: { headers?: Record<string, string> }) => {
          const sent =
            args instanceof Uint8Array
              ? { __bytesLength: args.length, __head: Array.from(args.slice(0, 4)), __headers: options?.headers ?? {} }
              : (args ?? {});
          const reply = await w.__cvIpc(cmd, sent);
          if ("err" in reply) throw reply.err;
          const value = reply.ok as { __base64?: string } | null;
          if (value && typeof value === "object" && typeof value.__base64 === "string") {
            return Uint8Array.from(atob(value.__base64), (c) => c.charCodeAt(0)).buffer;
          }
          return value;
        },
        // Écouteurs d'événements natifs, déclenchés par `requestWindowClose`.
        transformCallback: (callback: (event: unknown) => void) => (w.__callbacks as unknown[]).push(callback),
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        unregisterCallback: () => undefined,
        convertFileSrc: (path: string) => path,
      };
    });
  }
}

/** Simule un clic sur la croix de la fenêtre (événement natif `close-requested`). */
export const requestWindowClose = (page: Page) =>
  page.evaluate(() => {
    const callbacks = (window as unknown as { __callbacks: ((event: unknown) => void)[] }).__callbacks;
    callbacks.forEach((callback) => callback({ event: "tauri://close-requested", id: 1, payload: null }));
  });
