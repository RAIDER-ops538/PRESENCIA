-- Mots de passe de démonstration : Admin123!, Prof123!, Etudiant123!

INSERT INTO UTILISATEUR (nom, prenom, email, mot_de_passe_hache, role) VALUES
  ('Diallo', 'Awa', 'awa.diallo@universite.test', '$2b$10$7EjQGrJVjxdnvNDTPQPaMODfdwb.WfkrB7PDDBNtyszL2QGnfVwnO', 'administrateur'),
  ('Martin', 'Claire', 'claire.martin@universite.test', '$2b$10$kefag9y/2JsYb5yUok0k5uwJbFmqm5YCncaZd9jfwrWSou.seAuku', 'enseignant'),
  ('Nguyen', 'Julien', 'julien.nguyen@universite.test', '$2b$10$kefag9y/2JsYb5yUok0k5uwJbFmqm5YCncaZd9jfwrWSou.seAuku', 'enseignant'),
  ('Petit', 'Lina', 'lina.petit@universite.test', '$2b$10$NCohPInh6aqyrIDDRUwoHumknQMV5kOcAqjO5QPvS4d.AtPxK/5Pe', 'etudiant'),
  ('Bernard', 'Thomas', 'thomas.bernard@universite.test', '$2b$10$NCohPInh6aqyrIDDRUwoHumknQMV5kOcAqjO5QPvS4d.AtPxK/5Pe', 'etudiant'),
  ('Benali', 'Sara', 'sara.benali@universite.test', '$2b$10$NCohPInh6aqyrIDDRUwoHumknQMV5kOcAqjO5QPvS4d.AtPxK/5Pe', 'etudiant'),
  ('Moreau', 'Nathan', 'nathan.moreau@universite.test', '$2b$10$NCohPInh6aqyrIDDRUwoHumknQMV5kOcAqjO5QPvS4d.AtPxK/5Pe', 'etudiant'),
  ('Roux', 'Emma', 'emma.roux@universite.test', '$2b$10$NCohPInh6aqyrIDDRUwoHumknQMV5kOcAqjO5QPvS4d.AtPxK/5Pe', 'etudiant')
ON CONFLICT (email) DO NOTHING;

INSERT INTO GROUPE (nom, annee) VALUES
  ('L3 Informatique A', '2025-2026'),
  ('L3 Informatique B', '2025-2026'),
  ('M1 Architecture Logicielle', '2025-2026')
ON CONFLICT (nom) DO NOTHING;

INSERT INTO ENSEIGNANT (utilisateur_id, departement)
SELECT u.id, v.departement
FROM (VALUES
  ('claire.martin@universite.test', 'Informatique'),
  ('julien.nguyen@universite.test', 'Mathématiques')
) AS v(email, departement)
JOIN UTILISATEUR u ON u.email = v.email
ON CONFLICT (utilisateur_id) DO NOTHING;

INSERT INTO ETUDIANT (utilisateur_id, groupe_id, numero_etudiant)
SELECT u.id, g.id, v.numero_etudiant
FROM (VALUES
  ('lina.petit@universite.test', 'L3 Informatique A', 'ETU-2025001'),
  ('thomas.bernard@universite.test', 'L3 Informatique A', 'ETU-2025002'),
  ('sara.benali@universite.test', 'L3 Informatique A', 'ETU-2025003'),
  ('nathan.moreau@universite.test', 'L3 Informatique B', 'ETU-2025004'),
  ('emma.roux@universite.test', 'L3 Informatique B', 'ETU-2025005')
) AS v(email, groupe_nom, numero_etudiant)
JOIN UTILISATEUR u ON u.email = v.email
JOIN GROUPE g ON g.nom = v.groupe_nom
ON CONFLICT (utilisateur_id) DO NOTHING;

INSERT INTO COURS (code, intitule, enseignant_id, groupe_id)
SELECT v.code, v.intitule, e.id, g.id
FROM (VALUES
  ('WEB-301', 'Développement Web Full-Stack', 'claire.martin@universite.test', 'L3 Informatique A'),
  ('BDD-302', 'Bases de données avancées', 'claire.martin@universite.test', 'L3 Informatique A'),
  ('ALG-201', 'Algorithmique appliquée', 'julien.nguyen@universite.test', 'L3 Informatique B')
) AS v(code, intitule, enseignant_email, groupe_nom)
JOIN ENSEIGNANT e ON e.utilisateur_id = (SELECT id FROM UTILISATEUR WHERE email = v.enseignant_email)
JOIN GROUPE g ON g.nom = v.groupe_nom
ON CONFLICT (code) DO NOTHING;

INSERT INTO SEANCE (cours_id, date_seance, heure_debut, heure_fin, salle, appel_valide)
SELECT c.id, v.date_seance::DATE, v.heure_debut::TIME, v.heure_fin::TIME, v.salle, v.appel_valide
FROM (VALUES
  ('WEB-301', '2026-11-23', '08:30', '10:00', 'B204', TRUE),
  ('WEB-301', '2026-11-30', '08:30', '10:00', 'B204', FALSE),
  ('BDD-302', '2026-11-24', '10:15', '11:45', 'A112', TRUE),
  ('ALG-201', '2026-11-25', '14:00', '15:30', 'C308', TRUE)
) AS v(code, date_seance, heure_debut, heure_fin, salle, appel_valide)
JOIN COURS c ON c.code = v.code
ON CONFLICT (cours_id, date_seance, heure_debut) DO NOTHING;

INSERT INTO PRESENCE (seance_id, etudiant_id, statut, pointage_debut, date_saisie)
SELECT s.id, et.id, v.statut,
       CASE WHEN v.statut IN ('present', 'retard') THEN v.date_saisie::TIMESTAMP END,
       v.date_saisie::TIMESTAMP
FROM (VALUES
  ('WEB-301', '2026-11-23', 'lina.petit@universite.test', 'present', '2026-11-23 08:55:00'),
  ('WEB-301', '2026-11-23', 'thomas.bernard@universite.test', 'retard', '2026-11-23 09:05:00'),
  ('WEB-301', '2026-11-23', 'sara.benali@universite.test', 'absent', '2026-11-23 09:10:00'),
  ('WEB-301', '2026-11-30', 'lina.petit@universite.test', 'present', '2026-11-30 08:50:00'),
  ('WEB-301', '2026-11-30', 'thomas.bernard@universite.test', 'present', '2026-11-30 08:52:00'),
  ('WEB-301', '2026-11-30', 'sara.benali@universite.test', 'absent', '2026-11-30 09:08:00'),
  ('BDD-302', '2026-11-24', 'lina.petit@universite.test', 'absent', '2026-11-24 10:50:00'),
  ('BDD-302', '2026-11-24', 'thomas.bernard@universite.test', 'present', '2026-11-24 10:20:00'),
  ('BDD-302', '2026-11-24', 'sara.benali@universite.test', 'present', '2026-11-24 10:20:00'),
  ('ALG-201', '2026-11-25', 'nathan.moreau@universite.test', 'present', '2026-11-25 14:10:00'),
  ('ALG-201', '2026-11-25', 'emma.roux@universite.test', 'absent', '2026-11-25 14:45:00')
) AS v(code, date_seance, email, statut, date_saisie)
JOIN COURS c ON c.code = v.code
JOIN SEANCE s ON s.cours_id = c.id AND s.date_seance = v.date_seance::DATE
JOIN UTILISATEUR u ON u.email = v.email
JOIN ETUDIANT et ON et.utilisateur_id = u.id
ON CONFLICT (seance_id, etudiant_id) DO NOTHING;

INSERT INTO JUSTIFICATIF (presence_id, motif, fichier, statut, commentaire, traite_par, date_decision)
SELECT p.id, v.motif, v.fichier, v.statut, v.commentaire,
       admin.id, v.date_decision::TIMESTAMP
FROM (VALUES
  ('WEB-301', '2026-11-23', 'sara.benali@universite.test', 'Rendez-vous médical confirmé.', 'certificat-medical-demo.pdf', 'en_examen', NULL, NULL),
  ('BDD-302', '2026-11-24', 'lina.petit@universite.test', 'Convocation administrative.', 'convocation-demo.pdf', 'accepte', 'Pièce recevable.', '2026-11-25 16:30:00')
) AS v(code, date_seance, email, motif, fichier, statut, commentaire, date_decision)
JOIN COURS c ON c.code = v.code
JOIN SEANCE s ON s.cours_id = c.id AND s.date_seance = v.date_seance::DATE
JOIN UTILISATEUR u ON u.email = v.email
JOIN ETUDIANT et ON et.utilisateur_id = u.id
JOIN PRESENCE p ON p.seance_id = s.id AND p.etudiant_id = et.id AND p.statut = 'absent'
JOIN UTILISATEUR admin ON admin.email = 'awa.diallo@universite.test'
ON CONFLICT (presence_id) DO NOTHING;

INSERT INTO NOTIFICATION (utilisateur_id, presence_id, message)
SELECT et.utilisateur_id, p.id,
       'Votre absence du ' || TO_CHAR(s.date_seance, 'DD/MM/YYYY') || ' au cours ' || c.intitule || ' a été enregistrée.'
FROM PRESENCE p
JOIN ETUDIANT et ON et.id = p.etudiant_id
JOIN SEANCE s ON s.id = p.seance_id
JOIN COURS c ON c.id = s.cours_id
WHERE p.statut = 'absent'
  AND NOT EXISTS (
    SELECT 1 FROM NOTIFICATION n WHERE n.presence_id = p.id AND n.utilisateur_id = et.utilisateur_id
  );
