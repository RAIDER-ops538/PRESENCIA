const db = require("../db");
const { asyncHandler, httpError, validId } = require("../utils/http");

const attendanceByCourse = asyncHandler(async (_req, res) => {
  const [result, summary] = await Promise.all([
    db.query(
      `SELECT c.id AS cours_id, c.code, c.intitule, g.nom AS groupe_nom,
              uu.nom AS enseignant_nom, uu.prenom AS enseignant_prenom,
              COUNT(DISTINCT s.id)::INTEGER AS nombre_seances,
              COUNT(p.id) FILTER (WHERE p.statut = 'present')::INTEGER AS nombre_presents,
              COUNT(p.id) FILTER (WHERE p.statut = 'depart_anticipe')::INTEGER AS nombre_depart_anticipes,
              COUNT(p.id) FILTER (WHERE p.statut = 'retard')::INTEGER AS nombre_retards,
              COUNT(p.id) FILTER (WHERE p.statut = 'absent')::INTEGER AS nombre_absences,
              COUNT(p.id) FILTER (
                WHERE p.statut = 'absent' AND j.statut = 'accepte'
              )::INTEGER AS nombre_absences_justifiees,
              COUNT(p.id) FILTER (
                WHERE p.statut = 'absent' AND j.statut IS DISTINCT FROM 'accepte'
              )::INTEGER AS nombre_absences_injustifiees,
              COUNT(p.id)::INTEGER AS total_presences,
              ROUND(
                100.0 * COUNT(p.id) FILTER (WHERE p.statut IN ('present', 'retard', 'depart_anticipe'))
                / NULLIF(
                    COUNT(p.id) - COUNT(p.id) FILTER (
                      WHERE p.statut = 'absent' AND j.statut = 'accepte'
                    ),
                    0
                  ),
                1
              ) AS taux_assiduite,
              ROUND(
                100.0 * COUNT(p.id) FILTER (WHERE p.statut IN ('present', 'retard', 'depart_anticipe'))
                / NULLIF(
                    COUNT(p.id) - COUNT(p.id) FILTER (
                      WHERE p.statut = 'absent' AND j.statut = 'accepte'
                    ),
                    0
                  ),
                1
              ) AS taux_presence
       FROM COURS c
       JOIN GROUPE g ON g.id = c.groupe_id
       JOIN ENSEIGNANT e ON e.id = c.enseignant_id
       JOIN UTILISATEUR uu ON uu.id = e.utilisateur_id
       LEFT JOIN SEANCE s ON s.cours_id = c.id AND s.appel_valide = TRUE
       LEFT JOIN PRESENCE p ON p.seance_id = s.id
       LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
       GROUP BY c.id, c.code, c.intitule, g.nom, uu.nom, uu.prenom
       ORDER BY c.code`,
    ),
    db.query(
      `WITH presences AS (
         SELECT p.statut, p.pointage_debut, p.pointage_fin, j.statut AS justificatif_statut
         FROM PRESENCE p
         JOIN SEANCE s ON s.id = p.seance_id AND s.appel_valide = TRUE
         LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
       )
       SELECT COALESCE(
                ROUND(
                  100.0 * COUNT(*) FILTER (WHERE statut IN ('present', 'retard', 'depart_anticipe'))
                  / NULLIF(
                      COUNT(*) - COUNT(*) FILTER (
                        WHERE statut = 'absent' AND justificatif_statut = 'accepte'
                      ),
                      0
                    ),
                  1
                ),
                0
              ) AS taux_assiduite_global,
              COALESCE(
                ROUND(
                  100.0 * COUNT(*) FILTER (WHERE statut IN ('present', 'retard'))
                  / NULLIF(
                      COUNT(*) - COUNT(*) FILTER (
                        WHERE statut = 'absent' AND justificatif_statut = 'accepte'
                      ),
                      0
                    ),
                  1
                ),
                0
              ) AS taux_presence_global,
              (SELECT COUNT(*)::INTEGER FROM JUSTIFICATIF WHERE statut = 'en_examen')
                AS justificatifs_en_attente,
              (SELECT COUNT(*)::INTEGER FROM UTILISATEUR WHERE actif = TRUE)
                AS effectifs_actifs,
              (SELECT COUNT(*)::INTEGER FROM ETUDIANT et
               JOIN UTILISATEUR u ON u.id = et.utilisateur_id WHERE u.actif = TRUE)
                AS nombre_etudiants,
              COUNT(*) FILTER (WHERE pointage_debut IS NOT NULL)::INTEGER AS pointages_debut,
              COUNT(*) FILTER (WHERE pointage_fin IS NOT NULL)::INTEGER AS pointages_fin,
              COUNT(*) FILTER (WHERE statut = 'depart_anticipe')::INTEGER AS departs_anticipes
       FROM presences`,
    ),
  ]);
  res.json({ statistiques: result.rows, resume: summary.rows[0] });
});

const attendanceMatrix = asyncHandler(async (req, res) => {
  const courseId = req.query.cours_id;
  if (!validId(courseId)) throw httpError(400, "Un cours valide est obligatoire pour afficher la matrice.");

  const courseResult = await db.query(
    `SELECT c.id, c.code, c.intitule, c.groupe_id, g.nom AS groupe_nom
     FROM COURS c
     JOIN GROUPE g ON g.id = c.groupe_id
     WHERE c.id = $1`,
    [Number(courseId)],
  );
  const course = courseResult.rows[0];
  if (!course) throw httpError(404, "Cours introuvable.");

  const sessionResult = await db.query(
    `SELECT id, TO_CHAR(date_seance, 'YYYY-MM-DD') AS date_seance,
            heure_debut, heure_fin
     FROM SEANCE
     WHERE cours_id = $1 AND appel_valide = TRUE
     ORDER BY date_seance DESC, heure_debut DESC
     LIMIT 6`,
    [course.id],
  );
  const sessions = sessionResult.rows.reverse();
  const sessionIds = sessions.map((session) => session.id);
  const attendanceResult = await db.query(
    `SELECT et.id AS etudiant_id, u.nom, u.prenom, et.numero_etudiant,
            p.seance_id, p.statut, p.pointage_debut, p.pointage_fin,
            TO_CHAR(p.pointage_debut, 'HH24:MI') AS heure_debut,
            TO_CHAR(p.pointage_fin, 'HH24:MI') AS heure_fin,
            j.statut AS justificatif_statut
     FROM ETUDIANT et
     JOIN UTILISATEUR u ON u.id = et.utilisateur_id
     LEFT JOIN PRESENCE p ON p.etudiant_id = et.id AND p.seance_id = ANY($2::INTEGER[])
     LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
     WHERE et.groupe_id = $1
     ORDER BY u.nom, u.prenom`,
    [course.groupe_id, sessionIds],
  );
  const students = new Map();
  for (const row of attendanceResult.rows) {
    if (!students.has(row.etudiant_id)) {
      students.set(row.etudiant_id, {
        etudiant_id: row.etudiant_id,
        nom: row.nom,
        prenom: row.prenom,
        numero_etudiant: row.numero_etudiant,
        presences: {},
      });
    }
    if (row.seance_id) {
      students.get(row.etudiant_id).presences[row.seance_id] = {
        statut: row.statut,
        heure_debut: row.heure_debut,
        heure_fin: row.heure_fin,
        justificatif_statut: row.justificatif_statut,
      };
    }
  }
  res.json({ cours: course, seances: sessions, etudiants: [...students.values()] });
});

module.exports = { attendanceByCourse, attendanceMatrix };
