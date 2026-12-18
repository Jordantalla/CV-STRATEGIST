-- 0002 — Profil maître : identité, coordonnées, présentation (cahier des charges §4.1 A et B).
-- Un seul profil par installation (A7) : la ligne a toujours l'identifiant 1.
-- Tous les champs sont facultatifs : le profil se remplit progressivement.
-- Les contraintes doublent la validation applicative (défense en profondeur).

CREATE TABLE user_profile (
    id                    INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    first_name            TEXT CHECK (first_name IS NULL OR length(first_name) BETWEEN 1 AND 80),
    last_name             TEXT CHECK (last_name IS NULL OR length(last_name) BETWEEN 1 AND 80),
    headline              TEXT CHECK (headline IS NULL OR length(headline) BETWEEN 1 AND 120),
    current_status        TEXT CHECK (current_status IS NULL OR length(current_status) BETWEEN 1 AND 120),
    field                 TEXT CHECK (field IS NULL OR length(field) BETWEEN 1 AND 120),
    career_objective      TEXT CHECK (career_objective IS NULL OR length(career_objective) BETWEEN 1 AND 1000),
    career_summary        TEXT CHECK (career_summary IS NULL OR length(career_summary) BETWEEN 1 AND 2000),
    sought_position_types TEXT CHECK (sought_position_types IS NULL OR length(sought_position_types) BETWEEN 1 AND 200),
    mobility              TEXT CHECK (mobility IS NULL OR length(mobility) BETWEEN 1 AND 120),
    availability          TEXT CHECK (availability IS NULL OR length(availability) BETWEEN 1 AND 120),
    created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Une coordonnée par type. Le choix de celles affichées se fait CV par CV (lot L6).
CREATE TABLE contact_item (
    profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES user_profile (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN
                   ('email', 'phone', 'city', 'country', 'linkedin', 'github', 'portfolio', 'website')),
    value      TEXT NOT NULL CHECK (length(value) BETWEEN 1 AND 300),
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (profile_id, kind)
) STRICT;
