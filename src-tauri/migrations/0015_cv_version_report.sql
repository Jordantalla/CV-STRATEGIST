-- L21 : rapport ATS conservé avec chaque version (§7.5, D-037). Calculé par
-- l'interface au moment de l'enregistrement, puis figé comme le reste.
-- Absent des versions enregistrées avant L21.
ALTER TABLE cv_version ADD COLUMN report TEXT
    CHECK (report IS NULL OR (json_valid(report) AND length(report) <= 262144));
