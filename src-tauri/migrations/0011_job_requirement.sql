-- 0011 — Exigences d'une offre, vérifiées par l'utilisateur (§4.4, lot L16).

CREATE TABLE job_requirement (
    id         TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    offer_id   TEXT NOT NULL REFERENCES job_offer (id) ON DELETE CASCADE,
    category   TEXT NOT NULL CHECK (category IN
                   ('skill', 'tool', 'technology', 'certification', 'degree', 'experience',
                    'language', 'quality', 'mission')),
    label      TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 300),
    -- Une mission décrit le poste : elle n'a pas d'importance à classer.
    importance TEXT CHECK (importance IN ('mandatory', 'desired', 'complementary', 'to_confirm')),
    origin     TEXT NOT NULL CHECK (origin IN ('rule', 'user')),
    -- Phrase de l'offre d'où vient l'exigence ; absente si elle a été ajoutée à la main.
    quote      TEXT CHECK (quote IS NULL OR length(quote) BETWEEN 1 AND 600),
    sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
    CHECK ((category = 'mission') = (importance IS NULL))
) STRICT;

CREATE INDEX job_requirement_by_offer ON job_requirement (offer_id, sort_order);

-- Date de la dernière vérification ; `review_stale` : le texte a changé depuis.
ALTER TABLE job_offer ADD COLUMN reviewed_at TEXT;
ALTER TABLE job_offer ADD COLUMN review_stale INTEGER NOT NULL DEFAULT 0 CHECK (review_stale IN (0, 1));
