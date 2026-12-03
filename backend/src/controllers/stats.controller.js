const db = require("../db");
const { asyncHandler } = require("../utils/http");

const attendanceByCourse = asyncHandler(async (_req, res) => {
  const [result, summary] = await Promise.all([
    db.query(
      `SELECT c.id AS cours_id, c.code, c.intitule, g.nom AS groupe_nom,
              uu.nom AS enseignant_nom, uu.prenom AS enseignant_prenom,
              COUNT(DISTINCT s.id)::INTEGER AS nombre_seances,
              COUNT(p.id) FILTER (WHERE p.statut = 'present')::INTEGER AS nombre_presents,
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
                100.0 * COUNT(p.id) FILTER (WHERE p.statut IN ('present', 'retard'))
                / NULLIF(
                    COUNT(p.id) - COUNT(p.id) FILTER (
                      WHERE p.statut = 'absent' AND j.statut = 'accepte'
                    ),
                    0
                  ),
                1
              ) AS taux_assiduite,
              ROUND(
                100.0 * COUNT(p.id) FILTER (WHERE p.statut IN ('present', 'retard'))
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
         SELECT p.statut, j.statut AS justificatif_statut
         FROM PRESENCE p
         JOIN SEANCE s ON s.id = p.seance_id AND s.appel_valide = TRUE
         LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
       )
       SELECT COALESCE(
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
                AS effectifs_actifs
       FROM presences`,
    ),
  ]);
  res.json({ statistiques: result.rows, resume: summary.rows[0] });
});

module.exports = { attendanceByCourse };
