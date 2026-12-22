-- 0016 — Suivi des candidatures (cahier des charges §8, lot L24, D-040).
-- Les liens vers une offre ou une version de CV sont de simples rattachements :
-- les supprimer garde la candidature ; `cv_label` garde le nom du document envoyé.

CREATE TABLE application (
    id             TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    company        TEXT NOT NULL CHECK (length(trim(company)) BETWEEN 1 AND 120),
    position       TEXT NOT NULL CHECK (length(trim(position)) BETWEEN 1 AND 160),
    location       TEXT CHECK (location IS NULL OR length(location) BETWEEN 1 AND 120),
    contract_type  TEXT CHECK (contract_type IN
                       ('internship', 'apprenticeship', 'permanent', 'fixed_term',
                        'temporary', 'freelance', 'student_job')),
    offer_url      TEXT CHECK (offer_url IS NULL OR (length(offer_url) <= 2000
                       AND (offer_url LIKE 'http://%' OR offer_url LIKE 'https://%'))),
    applied_on     TEXT CHECK (applied_on IS NULL OR date(applied_on) = applied_on),
    offer_id       TEXT REFERENCES job_offer (id) ON DELETE SET NULL,
    cv_version_id  TEXT REFERENCES cv_version (id) ON DELETE SET NULL,
    cv_label       TEXT CHECK (cv_label IS NULL OR length(cv_label) BETWEEN 1 AND 300),
    cover_letter   TEXT CHECK (cover_letter IS NULL OR length(cover_letter) BETWEEN 1 AND 20000),
    status         TEXT NOT NULL CHECK (status IN
                       ('to_prepare', 'to_send', 'sent', 'waiting', 'interview',
                        'technical_test', 'rejected', 'offer_received', 'abandoned')),
    notes          TEXT CHECK (notes IS NULL OR length(notes) BETWEEN 1 AND 10000),
    follow_up_on   TEXT CHECK (follow_up_on IS NULL OR date(follow_up_on) = follow_up_on),
    next_action    TEXT CHECK (next_action IS NULL OR length(next_action) BETWEEN 1 AND 300),
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX application_updated_at ON application (updated_at DESC);
CREATE INDEX application_by_offer ON application (offer_id);
CREATE INDEX application_by_version ON application (cv_version_id);

-- Historique des statuts : une ligne à la création, puis à chaque changement.
CREATE TABLE application_event (
    id             TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
    application_id TEXT NOT NULL REFERENCES application (id) ON DELETE CASCADE,
    status         TEXT NOT NULL CHECK (status IN
                       ('to_prepare', 'to_send', 'sent', 'waiting', 'interview',
                        'technical_test', 'rejected', 'offer_received', 'abandoned')),
    at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX application_event_by_application ON application_event (application_id, at);
