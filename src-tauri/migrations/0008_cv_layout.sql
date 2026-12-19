-- L8 : réglages de mise en page de chaque CV et saut de page par rubrique (D-023).
-- Valeurs fermées : les mêmes listes sont proposées par l'interface et
-- vérifiées par Rust (db/cv.rs). Les CV existants prennent les valeurs par défaut.
ALTER TABLE cv_document ADD COLUMN font_size REAL NOT NULL DEFAULT 10.5
  CHECK (font_size IN (9, 9.5, 10, 10.5, 11, 11.5, 12));
ALTER TABLE cv_document ADD COLUMN margin_mm INTEGER NOT NULL DEFAULT 18
  CHECK (margin_mm IN (12, 15, 18, 20, 25));
ALTER TABLE cv_document ADD COLUMN accent TEXT NOT NULL DEFAULT '#1f4e79'
  CHECK (accent IN ('#1f4e79', '#0e5a6b', '#1d5c45', '#7a2335', '#3b4652', '#1a1c1e'));
ALTER TABLE cv_document ADD COLUMN body_font TEXT NOT NULL DEFAULT 'sans'
  CHECK (body_font IN ('sans', 'serif'));
ALTER TABLE cv_document ADD COLUMN spacing TEXT NOT NULL DEFAULT 'normal'
  CHECK (spacing IN ('compact', 'normal', 'airy'));
ALTER TABLE cv_document ADD COLUMN max_pages INTEGER NOT NULL DEFAULT 2
  CHECK (max_pages IN (1, 2));
ALTER TABLE cv_section ADD COLUMN page_break_before INTEGER NOT NULL DEFAULT 0
  CHECK (page_break_before IN (0, 1));
