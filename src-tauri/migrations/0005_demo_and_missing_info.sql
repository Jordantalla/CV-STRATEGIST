-- 0005 — Profil de démonstration et « Informations à compléter » (cahier des charges §15).
--
-- `demo_item` recense ce qu'un chargement de profil de démonstration a créé,
-- pour pouvoir le retirer précisément (§15 : « modifiable et supprimable ») sans
-- toucher à ce que l'utilisateur a ajouté ensuite.
-- `missing_info` garde les notes « à compléter » fournies avec ce profil
-- (libellé à vérifier, dates à confirmer…). Ce qui se déduit des données
-- (date absente, compétence sans justificatif) est calculé, jamais stocké.

CREATE TABLE demo_item (
    entity_type TEXT NOT NULL CHECK (entity_type IN
        ('identity', 'education', 'experience', 'skill', 'certification', 'project', 'language', 'job_target')),
    entity_id   TEXT NOT NULL CHECK (length(entity_id) BETWEEN 1 AND 36),
    PRIMARY KEY (entity_type, entity_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE missing_info (
    id         TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    rubric     TEXT NOT NULL CHECK (rubric IN
        ('identity', 'education', 'experience', 'skill', 'certification', 'project', 'language')),
    -- Entrée concernée, dans la table de la rubrique ; NULL : la rubrique entière.
    entity_id  TEXT CHECK (entity_id IS NULL OR length(entity_id) = 36),
    note       TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 500),
    sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
