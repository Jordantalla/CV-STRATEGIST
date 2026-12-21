-- 0010 — Offres d'emploi (cahier des charges §4.4, lot L15).
-- Le texte est une donnée non fiable : conservé tel quel, jamais interprété.

CREATE TABLE job_offer (
    id               TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    title            TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
    company          TEXT CHECK (company IS NULL OR length(company) BETWEEN 1 AND 120),
    location         TEXT CHECK (location IS NULL OR length(location) BETWEEN 1 AND 120),
    contract_type    TEXT CHECK (contract_type IN
                         ('internship', 'apprenticeship', 'permanent', 'fixed_term',
                          'temporary', 'freelance', 'student_job')),
    experience_level TEXT CHECK (experience_level IN
                         ('student', 'junior', 'intermediate', 'senior', 'expert')),
    -- L'objectif est un simple rattachement : le supprimer garde l'offre.
    target_id        TEXT REFERENCES job_target (id) ON DELETE SET NULL,
    source           TEXT NOT NULL CHECK (source IN ('text', 'pdf', 'docx', 'txt')),
    text             TEXT NOT NULL CHECK (length(trim(text)) BETWEEN 1 AND 50000),
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX job_offer_updated_at ON job_offer (updated_at DESC);
CREATE INDEX job_offer_by_target ON job_offer (target_id);
