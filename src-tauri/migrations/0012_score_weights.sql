-- L18 : pondérations du score de compatibilité (cahier des charges §4.5).
-- Une seule ligne, absente tant que l'utilisateur garde les valeurs conseillées.
-- Le score lui-même n'est pas enregistré : il est recalculé à chaque affichage.
CREATE TABLE score_weights (
    id             INTEGER PRIMARY KEY CHECK (id = 1),
    skills         INTEGER NOT NULL CHECK (skills BETWEEN 0 AND 100),
    experience     INTEGER NOT NULL CHECK (experience BETWEEN 0 AND 100),
    education      INTEGER NOT NULL CHECK (education BETWEEN 0 AND 100),
    tools          INTEGER NOT NULL CHECK (tools BETWEEN 0 AND 100),
    certifications INTEGER NOT NULL CHECK (certifications BETWEEN 0 AND 100),
    languages      INTEGER NOT NULL CHECK (languages BETWEEN 0 AND 100),
    CHECK (skills + experience + education + tools + certifications + languages > 0)
) STRICT;
