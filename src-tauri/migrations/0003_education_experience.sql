-- 0003 — Formations et expériences (cahier des charges §4.1 C et D).
-- Dates partielles en ISO 8601 : « 2023 » (année) ou « 2023-03 » (mois) ;
-- la précision se déduit de la longueur. NULL : date inconnue (à compléter).

CREATE TABLE education (
    id          TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    institution TEXT NOT NULL CHECK (length(institution) BETWEEN 1 AND 150),
    degree      TEXT CHECK (degree IS NULL OR length(degree) BETWEEN 1 AND 200),
    specialty   TEXT CHECK (specialty IS NULL OR length(specialty) BETWEEN 1 AND 150),
    start_date  TEXT CHECK (start_date IS NULL OR start_date GLOB '[12][0-9][0-9][0-9]'
                            OR start_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
    end_date    TEXT CHECK (end_date IS NULL OR end_date GLOB '[12][0-9][0-9][0-9]'
                            OR end_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
    location    TEXT CHECK (location IS NULL OR length(location) BETWEEN 1 AND 120),
    description TEXT CHECK (description IS NULL OR length(description) BETWEEN 1 AND 2000),
    status      TEXT NOT NULL CHECK (status IN ('obtained', 'in_progress', 'interrupted')),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (start_date IS NULL OR end_date IS NULL OR substr(start_date, 1, 4) <= substr(end_date, 1, 4))
) STRICT;

CREATE TABLE experience (
    id            TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    kind          TEXT NOT NULL CHECK (kind IN ('job', 'internship', 'apprenticeship', 'academic_project',
                                                'personal_project', 'volunteer', 'freelance')),
    title         TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
    organization  TEXT CHECK (organization IS NULL OR length(organization) BETWEEN 1 AND 150),
    contract_type TEXT CHECK (contract_type IS NULL OR contract_type IN
                      ('internship', 'apprenticeship', 'permanent', 'fixed_term', 'temporary', 'freelance', 'student_job')),
    start_date    TEXT CHECK (start_date IS NULL OR start_date GLOB '[12][0-9][0-9][0-9]'
                              OR start_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
    end_date      TEXT CHECK (end_date IS NULL OR end_date GLOB '[12][0-9][0-9][0-9]'
                              OR end_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
    is_current    INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
    location      TEXT CHECK (location IS NULL OR length(location) BETWEEN 1 AND 120),
    tools         TEXT CHECK (tools IS NULL OR length(tools) BETWEEN 1 AND 500),
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (is_current = 0 OR end_date IS NULL),
    CHECK (start_date IS NULL OR end_date IS NULL OR substr(start_date, 1, 4) <= substr(end_date, 1, 4))
) STRICT;

-- Un élément par ligne : chacun pourra être choisi et reformulé dans un CV.
-- L'identifiant est conservé quand l'expérience est modifiée.
CREATE TABLE experience_item (
    id            TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    experience_id TEXT NOT NULL REFERENCES experience (id) ON DELETE CASCADE,
    kind          TEXT NOT NULL CHECK (kind IN ('mission', 'responsibility', 'achievement', 'result')),
    text          TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 500),
    sort_order    INTEGER NOT NULL CHECK (sort_order >= 0)
) STRICT;

CREATE INDEX experience_item_by_experience ON experience_item (experience_id, sort_order);
