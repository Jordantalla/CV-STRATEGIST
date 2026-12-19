-- L9 : versions enregistrées d'un CV (§5.3, proposition §6.3 et A2, D-024).
--
-- Une version est un INSTANTANÉ FIGÉ : elle garde l'état du CV (sélection,
-- ordre, mise en page) et son contenu résolu, tel qu'il a été rendu. Modifier
-- ensuite le profil ou le CV ne la change pas. Elle ne se modifie jamais
-- (déclencheur) ; elle peut être supprimée, et disparaît avec son CV.
CREATE TABLE cv_version (
    id         TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    cv_id      TEXT NOT NULL REFERENCES cv_document (id) ON DELETE CASCADE,
    label      TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 80),
    -- État enregistrable du CV (forme de la commande cv_save).
    state      TEXT NOT NULL CHECK (json_valid(state) AND length(state) <= 262144),
    -- Contenu résolu et mise en page, prêts à rendre (forme de CvRenderData).
    render     TEXT NOT NULL CHECK (json_valid(render) AND length(render) <= 1048576),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX cv_version_by_cv ON cv_version (cv_id, created_at DESC);

CREATE TRIGGER cv_version_immuable BEFORE UPDATE ON cv_version
BEGIN
    SELECT RAISE(ABORT, 'une version de CV ne se modifie pas');
END;
