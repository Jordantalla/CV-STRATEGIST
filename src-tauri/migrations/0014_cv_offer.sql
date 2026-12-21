-- L20 : offre pour laquelle un CV a été préparé (D-036). Simple rattachement :
-- supprimer l'offre garde le CV.
ALTER TABLE cv_document ADD COLUMN offer_id TEXT REFERENCES job_offer (id) ON DELETE SET NULL;

CREATE INDEX cv_document_by_offer ON cv_document (offer_id);
