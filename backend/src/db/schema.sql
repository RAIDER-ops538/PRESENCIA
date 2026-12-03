CREATE TABLE IF NOT EXISTS UTILISATEUR (
  id SERIAL PRIMARY KEY,
  nom VARCHAR(100) NOT NULL,
  prenom VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mot_de_passe_hache VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('etudiant', 'enseignant', 'administrateur')),
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  statut_validation VARCHAR(20) NOT NULL DEFAULT 'valide'
    CHECK (statut_validation IN ('en_attente', 'valide')),
  date_creation TIMESTAMP NOT NULL DEFAULT NOW()
);

ALTER TABLE UTILISATEUR ADD COLUMN IF NOT EXISTS statut_validation VARCHAR(20);
UPDATE UTILISATEUR SET statut_validation = 'valide' WHERE statut_validation IS NULL;
ALTER TABLE UTILISATEUR ALTER COLUMN statut_validation SET DEFAULT 'valide';
ALTER TABLE UTILISATEUR ALTER COLUMN statut_validation SET NOT NULL;
ALTER TABLE UTILISATEUR DROP CONSTRAINT IF EXISTS utilisateur_statut_validation_check;
ALTER TABLE UTILISATEUR ADD CONSTRAINT utilisateur_statut_validation_check
  CHECK (statut_validation IN ('en_attente', 'valide'));

CREATE TABLE IF NOT EXISTS GROUPE (
  id SERIAL PRIMARY KEY,
  nom VARCHAR(100) NOT NULL UNIQUE,
  annee VARCHAR(20) NOT NULL
);

CREATE TABLE IF NOT EXISTS ETUDIANT (
  id SERIAL PRIMARY KEY,
  utilisateur_id INTEGER NOT NULL UNIQUE REFERENCES UTILISATEUR(id) ON DELETE CASCADE,
  groupe_id INTEGER NOT NULL REFERENCES GROUPE(id),
  numero_etudiant VARCHAR(50) NOT NULL UNIQUE,
  qr_token UUID NOT NULL DEFAULT gen_random_uuid()
);

ALTER TABLE ETUDIANT ADD COLUMN IF NOT EXISTS qr_token UUID;
UPDATE ETUDIANT SET qr_token = gen_random_uuid() WHERE qr_token IS NULL;
ALTER TABLE ETUDIANT ALTER COLUMN qr_token SET DEFAULT gen_random_uuid();
ALTER TABLE ETUDIANT ALTER COLUMN qr_token SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS etudiant_qr_token_idx ON ETUDIANT (qr_token);

CREATE TABLE IF NOT EXISTS ENSEIGNANT (
  id SERIAL PRIMARY KEY,
  utilisateur_id INTEGER NOT NULL UNIQUE REFERENCES UTILISATEUR(id) ON DELETE CASCADE,
  departement VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS COURS (
  id SERIAL PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  intitule VARCHAR(150) NOT NULL,
  enseignant_id INTEGER NOT NULL REFERENCES ENSEIGNANT(id),
  groupe_id INTEGER NOT NULL REFERENCES GROUPE(id)
);

CREATE TABLE IF NOT EXISTS SEANCE (
  id SERIAL PRIMARY KEY,
  cours_id INTEGER NOT NULL REFERENCES COURS(id) ON DELETE CASCADE,
  date_seance DATE NOT NULL,
  heure_debut TIME NOT NULL,
  heure_fin TIME NOT NULL,
  debut_ouverture_avant_minutes SMALLINT NOT NULL DEFAULT 10 CHECK (debut_ouverture_avant_minutes BETWEEN 0 AND 180),
  debut_fermeture_avant_fin_minutes SMALLINT NOT NULL DEFAULT 30 CHECK (debut_fermeture_avant_fin_minutes BETWEEN 0 AND 180),
  fin_ouverture_avant_minutes SMALLINT NOT NULL DEFAULT 15 CHECK (fin_ouverture_avant_minutes BETWEEN 0 AND 180),
  fin_fermeture_apres_minutes SMALLINT NOT NULL DEFAULT 10 CHECK (fin_fermeture_apres_minutes BETWEEN 0 AND 180),
  salle VARCHAR(50) NOT NULL,
  appel_valide BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (heure_fin > heure_debut)
);

ALTER TABLE SEANCE ADD COLUMN IF NOT EXISTS debut_ouverture_avant_minutes SMALLINT;
ALTER TABLE SEANCE ADD COLUMN IF NOT EXISTS debut_fermeture_avant_fin_minutes SMALLINT;
ALTER TABLE SEANCE ADD COLUMN IF NOT EXISTS fin_ouverture_avant_minutes SMALLINT;
ALTER TABLE SEANCE ADD COLUMN IF NOT EXISTS fin_fermeture_apres_minutes SMALLINT;
UPDATE SEANCE
SET debut_ouverture_avant_minutes = COALESCE(debut_ouverture_avant_minutes, 10),
    debut_fermeture_avant_fin_minutes = COALESCE(
      debut_fermeture_avant_fin_minutes,
      LEAST(30, GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (heure_fin - heure_debut)) / 60)::INTEGER - 15))
    ),
    fin_ouverture_avant_minutes = COALESCE(fin_ouverture_avant_minutes, 15),
    fin_fermeture_apres_minutes = COALESCE(fin_fermeture_apres_minutes, 10);
ALTER TABLE SEANCE ALTER COLUMN debut_ouverture_avant_minutes SET DEFAULT 10;
ALTER TABLE SEANCE ALTER COLUMN debut_ouverture_avant_minutes SET NOT NULL;
ALTER TABLE SEANCE ALTER COLUMN debut_fermeture_avant_fin_minutes SET DEFAULT 30;
ALTER TABLE SEANCE ALTER COLUMN debut_fermeture_avant_fin_minutes SET NOT NULL;
ALTER TABLE SEANCE ALTER COLUMN fin_ouverture_avant_minutes SET DEFAULT 15;
ALTER TABLE SEANCE ALTER COLUMN fin_ouverture_avant_minutes SET NOT NULL;
ALTER TABLE SEANCE ALTER COLUMN fin_fermeture_apres_minutes SET DEFAULT 10;
ALTER TABLE SEANCE ALTER COLUMN fin_fermeture_apres_minutes SET NOT NULL;
ALTER TABLE SEANCE DROP CONSTRAINT IF EXISTS seance_debut_ouverture_avant_minutes_check;
ALTER TABLE SEANCE ADD CONSTRAINT seance_debut_ouverture_avant_minutes_check
  CHECK (debut_ouverture_avant_minutes BETWEEN 0 AND 180);
ALTER TABLE SEANCE DROP CONSTRAINT IF EXISTS seance_debut_fermeture_avant_fin_minutes_check;
ALTER TABLE SEANCE ADD CONSTRAINT seance_debut_fermeture_avant_fin_minutes_check
  CHECK (debut_fermeture_avant_fin_minutes BETWEEN 0 AND 180);
ALTER TABLE SEANCE DROP CONSTRAINT IF EXISTS seance_fin_ouverture_avant_minutes_check;
ALTER TABLE SEANCE ADD CONSTRAINT seance_fin_ouverture_avant_minutes_check
  CHECK (fin_ouverture_avant_minutes BETWEEN 0 AND 180);
ALTER TABLE SEANCE DROP CONSTRAINT IF EXISTS seance_fin_fermeture_apres_minutes_check;
ALTER TABLE SEANCE ADD CONSTRAINT seance_fin_fermeture_apres_minutes_check
  CHECK (fin_fermeture_apres_minutes BETWEEN 0 AND 180);

CREATE TABLE IF NOT EXISTS PRESENCE (
  id SERIAL PRIMARY KEY,
  seance_id INTEGER NOT NULL REFERENCES SEANCE(id) ON DELETE CASCADE,
  etudiant_id INTEGER NOT NULL REFERENCES ETUDIANT(id) ON DELETE CASCADE,
  statut VARCHAR(20) NOT NULL CHECK (statut IN ('present', 'absent', 'retard', 'depart_anticipe')),
  pointage_debut TIMESTAMP,
  pointage_fin TIMESTAMP,
  date_saisie TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (seance_id, etudiant_id)
);

ALTER TABLE PRESENCE ADD COLUMN IF NOT EXISTS pointage_debut TIMESTAMP;
ALTER TABLE PRESENCE ADD COLUMN IF NOT EXISTS pointage_fin TIMESTAMP;
UPDATE PRESENCE
SET pointage_debut = date_saisie
WHERE statut IN ('present', 'retard') AND pointage_debut IS NULL;
ALTER TABLE PRESENCE DROP CONSTRAINT IF EXISTS presence_statut_check;
ALTER TABLE PRESENCE ADD CONSTRAINT presence_statut_check
  CHECK (statut IN ('present', 'absent', 'retard', 'depart_anticipe'));
ALTER TABLE PRESENCE DROP CONSTRAINT IF EXISTS presence_pointage_fin_check;
ALTER TABLE PRESENCE ADD CONSTRAINT presence_pointage_fin_check
  CHECK (pointage_fin IS NULL OR (pointage_debut IS NOT NULL AND pointage_fin >= pointage_debut));

CREATE TABLE IF NOT EXISTS JUSTIFICATIF (
  id SERIAL PRIMARY KEY,
  presence_id INTEGER NOT NULL UNIQUE REFERENCES PRESENCE(id) ON DELETE CASCADE,
  motif TEXT NOT NULL,
  fichier VARCHAR(255) NOT NULL,
  statut VARCHAR(20) NOT NULL DEFAULT 'en_examen'
    CHECK (statut IN ('en_examen', 'accepte', 'refuse')),
  commentaire TEXT,
  traite_par INTEGER REFERENCES UTILISATEUR(id),
  date_depot TIMESTAMP NOT NULL DEFAULT NOW(),
  date_decision TIMESTAMP
);

CREATE TABLE IF NOT EXISTS NOTIFICATION (
  id SERIAL PRIMARY KEY,
  utilisateur_id INTEGER NOT NULL REFERENCES UTILISATEUR(id) ON DELETE CASCADE,
  presence_id INTEGER NOT NULL REFERENCES PRESENCE(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  lue BOOLEAN NOT NULL DEFAULT FALSE,
  date_envoi TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS presence_etudiant_statut_idx ON PRESENCE (etudiant_id, statut);
CREATE INDEX IF NOT EXISTS notification_utilisateur_date_idx ON NOTIFICATION (utilisateur_id, date_envoi DESC);
CREATE UNIQUE INDEX IF NOT EXISTS seance_course_date_start_idx ON SEANCE (cours_id, date_seance, heure_debut);
