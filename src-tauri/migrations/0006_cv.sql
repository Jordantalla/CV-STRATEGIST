-- 0006 — CV créés à partir du profil maître (lot L6, cahier des charges §4.1 A, §5).
--
-- Un CV ne copie pas le profil : il en est une SÉLECTION ordonnée. Chaque
-- entrée pointe vers sa source par une vraie clé étrangère (une colonne par
-- type, comme `skill_evidence`) : supprimer une entrée du profil la retire
-- des CV, sans référence orpheline. Les instantanés figés viendront avec les
-- versions (lot L9).

CREATE TABLE cv_document (
    id         TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    title      TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    target_id  TEXT REFERENCES job_target (id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX cv_document_updated_at ON cv_document (updated_at DESC);
CREATE INDEX cv_document_by_target ON cv_document (target_id);

-- Coordonnées affichées sur ce CV (§4.1 A : « choisir les informations à
-- afficher sur chaque CV ») : une ligne présente = affichée.
CREATE TABLE cv_contact (
    cv_id TEXT NOT NULL REFERENCES cv_document (id) ON DELETE CASCADE,
    kind  TEXT NOT NULL CHECK (kind IN
              ('email', 'phone', 'city', 'country', 'linkedin', 'github', 'portfolio', 'website')),
    PRIMARY KEY (cv_id, kind)
) STRICT, WITHOUT ROWID;

-- Toutes les rubriques existent pour chaque CV ; `included` dit si elles y figurent.
CREATE TABLE cv_section (
    id         TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    cv_id      TEXT NOT NULL REFERENCES cv_document (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN
                   ('summary', 'experience', 'education', 'projects', 'certifications', 'skills', 'languages')),
    title      TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
    included   INTEGER NOT NULL CHECK (included IN (0, 1)),
    sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
    UNIQUE (cv_id, kind)
) STRICT;

CREATE TABLE cv_entry (
    id               TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    section_id       TEXT NOT NULL REFERENCES cv_section (id) ON DELETE CASCADE,
    experience_id    TEXT REFERENCES experience (id) ON DELETE CASCADE,
    education_id     TEXT REFERENCES education (id) ON DELETE CASCADE,
    project_id       TEXT REFERENCES project (id) ON DELETE CASCADE,
    certification_id TEXT REFERENCES certification (id) ON DELETE CASCADE,
    skill_id         TEXT REFERENCES skill (id) ON DELETE CASCADE,
    language_id      TEXT REFERENCES language (id) ON DELETE CASCADE,
    sort_order       INTEGER NOT NULL CHECK (sort_order >= 0),
    CHECK ((experience_id IS NOT NULL) + (education_id IS NOT NULL) + (project_id IS NOT NULL)
           + (certification_id IS NOT NULL) + (skill_id IS NOT NULL) + (language_id IS NOT NULL) = 1)
) STRICT;

CREATE INDEX cv_entry_by_section ON cv_entry (section_id, sort_order);
-- Une source au plus une fois par rubrique ; ces index servent aussi aux
-- suppressions en cascade depuis le profil.
CREATE UNIQUE INDEX cv_entry_experience ON cv_entry (experience_id, section_id) WHERE experience_id IS NOT NULL;
CREATE UNIQUE INDEX cv_entry_education ON cv_entry (education_id, section_id) WHERE education_id IS NOT NULL;
CREATE UNIQUE INDEX cv_entry_project ON cv_entry (project_id, section_id) WHERE project_id IS NOT NULL;
CREATE UNIQUE INDEX cv_entry_certification ON cv_entry (certification_id, section_id) WHERE certification_id IS NOT NULL;
CREATE UNIQUE INDEX cv_entry_skill ON cv_entry (skill_id, section_id) WHERE skill_id IS NOT NULL;
CREATE UNIQUE INDEX cv_entry_language ON cv_entry (language_id, section_id) WHERE language_id IS NOT NULL;

-- Éléments détaillés d'une expérience masqués dans ce CV. Les autres sont
-- affichés, y compris ceux ajoutés ensuite au profil (le CV suit le profil).
CREATE TABLE cv_hidden_item (
    entry_id TEXT NOT NULL REFERENCES cv_entry (id) ON DELETE CASCADE,
    item_id  TEXT NOT NULL REFERENCES experience_item (id) ON DELETE CASCADE,
    PRIMARY KEY (entry_id, item_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX cv_hidden_item_by_item ON cv_hidden_item (item_id);
