-- 0004 — Compétences et justificatifs, certifications, projets, langues
-- (cahier des charges §4.1 E à H).

CREATE TABLE certification (
    id               TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    name             TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    issuer           TEXT CHECK (issuer IS NULL OR length(issuer) BETWEEN 1 AND 150),
    date             TEXT CHECK (date IS NULL OR date GLOB '[12][0-9][0-9][0-9]'
                                 OR date GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
    duration         TEXT CHECK (duration IS NULL OR length(duration) BETWEEN 1 AND 60),
    credential_id    TEXT CHECK (credential_id IS NULL OR length(credential_id) BETWEEN 1 AND 100),
    verification_url TEXT CHECK (verification_url IS NULL OR (length(verification_url) BETWEEN 1 AND 300
                                 AND (verification_url LIKE 'https://%' OR verification_url LIKE 'http://%'))),
    status           TEXT NOT NULL CHECK (status IN ('obtained', 'in_progress', 'planned')),
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE project (
    id            TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    kind          TEXT NOT NULL CHECK (kind IN ('personal', 'academic')),
    status        TEXT CHECK (status IS NULL OR status IN ('in_development', 'completed', 'abandoned')),
    goal          TEXT CHECK (goal IS NULL OR length(goal) BETWEEN 1 AND 1000),
    context       TEXT CHECK (context IS NULL OR length(context) BETWEEN 1 AND 1000),
    description   TEXT CHECK (description IS NULL OR length(description) BETWEEN 1 AND 3000),
    technologies  TEXT CHECK (technologies IS NULL OR length(technologies) BETWEEN 1 AND 500),
    contributions TEXT CHECK (contributions IS NULL OR length(contributions) BETWEEN 1 AND 2000),
    results       TEXT CHECK (results IS NULL OR length(results) BETWEEN 1 AND 2000),
    repo_url      TEXT CHECK (repo_url IS NULL OR (length(repo_url) BETWEEN 1 AND 300
                              AND (repo_url LIKE 'https://%' OR repo_url LIKE 'http://%'))),
    demo_url      TEXT CHECK (demo_url IS NULL OR (length(demo_url) BETWEEN 1 AND 300
                              AND (demo_url LIKE 'https://%' OR demo_url LIKE 'http://%'))),
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Niveau global : langue maternelle ou CECRL ; chaque activité langagière : CECRL.
CREATE TABLE language (
    id            TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    name          TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(name) BETWEEN 1 AND 60),
    overall_level TEXT CHECK (overall_level IS NULL OR overall_level IN ('native', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1')),
    listening     TEXT CHECK (listening IS NULL OR listening IN ('C2', 'C1', 'B2', 'B1', 'A2', 'A1')),
    speaking      TEXT CHECK (speaking IS NULL OR speaking IN ('C2', 'C1', 'B2', 'B1', 'A2', 'A1')),
    reading       TEXT CHECK (reading IS NULL OR reading IN ('C2', 'C1', 'B2', 'B1', 'A2', 'A1')),
    writing       TEXT CHECK (writing IS NULL OR writing IN ('C2', 'C1', 'B2', 'B1', 'A2', 'A1')),
    certification TEXT CHECK (certification IS NULL OR length(certification) BETWEEN 1 AND 150),
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE skill (
    id             TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    name           TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(name) BETWEEN 1 AND 100),
    category       TEXT NOT NULL CHECK (category IN ('technical', 'it', 'business', 'organizational', 'behavioral')),
    declared_level TEXT CHECK (declared_level IS NULL OR declared_level IN
                       ('beginner', 'intermediate', 'operational', 'advanced', 'expert')),
    mastery_status TEXT NOT NULL CHECK (mastery_status IN ('theoretical', 'lab', 'project', 'professional', 'learning')),
    usage_context  TEXT CHECK (usage_context IS NULL OR length(usage_context) BETWEEN 1 AND 500),
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Justificatif d'une compétence : exactement une source, avec une vraie clé
-- étrangère par type (intégrité garantie par la base, suppression en cascade).
CREATE TABLE skill_evidence (
    skill_id         TEXT NOT NULL REFERENCES skill (id) ON DELETE CASCADE,
    experience_id    TEXT REFERENCES experience (id) ON DELETE CASCADE,
    project_id       TEXT REFERENCES project (id) ON DELETE CASCADE,
    education_id     TEXT REFERENCES education (id) ON DELETE CASCADE,
    certification_id TEXT REFERENCES certification (id) ON DELETE CASCADE,
    sort_order       INTEGER NOT NULL CHECK (sort_order >= 0),
    CHECK ((experience_id IS NOT NULL) + (project_id IS NOT NULL)
           + (education_id IS NOT NULL) + (certification_id IS NOT NULL) = 1)
) STRICT;

CREATE INDEX skill_evidence_by_skill ON skill_evidence (skill_id, sort_order);
-- Une même source ne justifie qu'une fois une compétence (index uniques partiels :
-- une contrainte UNIQUE ordinaire laisserait passer les doublons à cause des NULL).
CREATE UNIQUE INDEX skill_evidence_experience ON skill_evidence (experience_id, skill_id) WHERE experience_id IS NOT NULL;
CREATE UNIQUE INDEX skill_evidence_project ON skill_evidence (project_id, skill_id) WHERE project_id IS NOT NULL;
CREATE UNIQUE INDEX skill_evidence_education ON skill_evidence (education_id, skill_id) WHERE education_id IS NOT NULL;
CREATE UNIQUE INDEX skill_evidence_certification ON skill_evidence (certification_id, skill_id) WHERE certification_id IS NOT NULL;
