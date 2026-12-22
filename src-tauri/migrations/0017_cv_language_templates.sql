-- foreign_keys: off
-- 0017 — Phase 4 (D-041) : langue de chaque CV et modèles 4 à 7.
--
-- La contrainte sur `template` ne peut pas être élargie en place : la table
-- est reconstruite selon la procédure de SQLite (nouvelle table, copie,
-- suppression, renommage), clés étrangères suspendues. Le programme de
-- migration vérifie ensuite toutes les références avant de valider, et la
-- copie automatique de la base a été faite avant (D-031).

CREATE TABLE cv_document_new (
    id            TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    title         TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    target_id     TEXT REFERENCES job_target (id) ON DELETE SET NULL,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    template      TEXT NOT NULL DEFAULT 'ats_minimal'
                  CHECK (template IN ('ats_minimal', 'modern', 'junior', 'technical', 'management', 'experienced', 'international')),
    font_size     REAL NOT NULL DEFAULT 10.5 CHECK (font_size IN (9, 9.5, 10, 10.5, 11, 11.5, 12)),
    margin_mm     INTEGER NOT NULL DEFAULT 18 CHECK (margin_mm IN (12, 15, 18, 20, 25)),
    accent        TEXT NOT NULL DEFAULT '#1f4e79'
                  CHECK (accent IN ('#1f4e79', '#0e5a6b', '#1d5c45', '#7a2335', '#3b4652', '#1a1c1e')),
    body_font     TEXT NOT NULL DEFAULT 'sans' CHECK (body_font IN ('sans', 'serif')),
    spacing       TEXT NOT NULL DEFAULT 'normal' CHECK (spacing IN ('compact', 'normal', 'airy')),
    max_pages     INTEGER NOT NULL DEFAULT 2 CHECK (max_pages IN (1, 2)),
    headline_base TEXT CHECK (length(headline_base) <= 120),
    headline_text TEXT
                  CHECK ((headline_text IS NULL) = (headline_base IS NULL) AND length(trim(headline_text)) BETWEEN 1 AND 120),
    summary_base  TEXT CHECK (length(summary_base) <= 2000),
    summary_text  TEXT
                  CHECK ((summary_text IS NULL) = (summary_base IS NULL) AND length(trim(summary_text)) BETWEEN 1 AND 2000),
    offer_id      TEXT REFERENCES job_offer (id) ON DELETE SET NULL,
    language      TEXT NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'en'))
) STRICT;

INSERT INTO cv_document_new
    (id, title, target_id, created_at, updated_at, template, font_size, margin_mm, accent, body_font, spacing,
     max_pages, headline_base, headline_text, summary_base, summary_text, offer_id)
SELECT id, title, target_id, created_at, updated_at, template, font_size, margin_mm, accent, body_font, spacing,
       max_pages, headline_base, headline_text, summary_base, summary_text, offer_id
FROM cv_document;

DROP TABLE cv_document;
ALTER TABLE cv_document_new RENAME TO cv_document;

CREATE INDEX cv_document_updated_at ON cv_document (updated_at DESC);
CREATE INDEX cv_document_by_target ON cv_document (target_id);
CREATE INDEX cv_document_by_offer ON cv_document (offer_id);

-- L29 : intitulé d'une entrée (poste, diplôme, projet, certification, compétence,
-- langue) propre à un CV, avec le texte du profil au moment de l'écriture (D-035).
ALTER TABLE cv_entry ADD COLUMN title_base TEXT CHECK (length(title_base) <= 300);
ALTER TABLE cv_entry ADD COLUMN title_text TEXT
    CHECK ((title_text IS NULL) = (title_base IS NULL) AND length(trim(title_text)) BETWEEN 1 AND 300);
