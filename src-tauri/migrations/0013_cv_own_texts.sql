-- L19 : textes propres à un CV (D-035). Le profil n'est jamais modifié.
--
-- `*_text` remplace le texte du profil sur ce CV seulement. `*_base` garde le
-- texte du profil au moment de l'écriture (vide s'il n'y en avait pas) : s'il
-- diffère du profil actuel, l'interface le signale. Les deux vont ensemble.
ALTER TABLE cv_document ADD COLUMN headline_base TEXT CHECK (length(headline_base) <= 120);
ALTER TABLE cv_document ADD COLUMN headline_text TEXT
    CHECK ((headline_text IS NULL) = (headline_base IS NULL) AND length(trim(headline_text)) BETWEEN 1 AND 120);
ALTER TABLE cv_document ADD COLUMN summary_base TEXT CHECK (length(summary_base) <= 2000);
ALTER TABLE cv_document ADD COLUMN summary_text TEXT
    CHECK ((summary_text IS NULL) = (summary_base IS NULL) AND length(trim(summary_text)) BETWEEN 1 AND 2000);

-- Mission, réalisation ou résultat reformulé pour ce CV. Supprimer l'élément du
-- profil, ou retirer l'expérience du CV, supprime aussi ce texte.
CREATE TABLE cv_item_text (
    entry_id  TEXT NOT NULL REFERENCES cv_entry (id) ON DELETE CASCADE,
    item_id   TEXT NOT NULL REFERENCES experience_item (id) ON DELETE CASCADE,
    text      TEXT NOT NULL CHECK (length(trim(text)) BETWEEN 1 AND 500),
    base_text TEXT NOT NULL CHECK (length(base_text) BETWEEN 1 AND 500),
    PRIMARY KEY (entry_id, item_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX cv_item_text_by_item ON cv_item_text (item_id);
