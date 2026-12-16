-- 0001 — Objectifs professionnels (cahier des charges §4.3).
-- Les contraintes doublent la validation applicative (défense en profondeur).

CREATE TABLE job_target (
    id               TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    title            TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    sector           TEXT CHECK (sector IS NULL OR length(sector) BETWEEN 1 AND 120),
    experience_level TEXT CHECK (experience_level IN
                         ('student', 'junior', 'intermediate', 'senior', 'expert')),
    contract_type    TEXT CHECK (contract_type IN
                         ('internship', 'apprenticeship', 'permanent', 'fixed_term',
                          'temporary', 'freelance', 'student_job')),
    location         TEXT CHECK (location IS NULL OR length(location) BETWEEN 1 AND 120),
    description      TEXT CHECK (description IS NULL OR length(description) BETWEEN 1 AND 5000),
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX job_target_updated_at ON job_target (updated_at DESC);
