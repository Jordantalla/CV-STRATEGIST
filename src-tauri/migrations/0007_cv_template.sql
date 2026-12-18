-- L7 : modèle de mise en page choisi pour chaque CV (D-022).
-- Les CV existants prennent le modèle par défaut, « ATS minimaliste ».
ALTER TABLE cv_document
  ADD COLUMN template TEXT NOT NULL DEFAULT 'ats_minimal'
  CHECK (template IN ('ats_minimal', 'modern', 'junior'));
