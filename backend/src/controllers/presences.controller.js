const crypto = require("node:crypto");
const db = require("../db");
const { asyncHandler, httpError } = require("../utils/http");

const myProfile = asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT et.id, et.numero_etudiant, u.nom, u.prenom, u.actif, g.nom AS groupe_nom
     FROM ETUDIANT et
     JOIN UTILISATEUR u ON u.id = et.utilisateur_id
     JOIN GROUPE g ON g.id = et.groupe_id
     WHERE et.utilisateur_id = $1`,
    [req.user.id],
  );
  if (!result.rows[0]) throw httpError(404, "Profil étudiant introuvable.");
  res.json({ etudiant: result.rows[0] });
});

const issueQrToken = asyncHandler(async (req, res) => {
  const result = await db.query(
    "SELECT numero_etudiant FROM ETUDIANT WHERE utilisateur_id = $1",
    [req.user.id],
  );
  const student = result.rows[0];
  if (!student) throw httpError(404, "Profil étudiant introuvable.");

  const signingSecret = process.env.QR_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!signingSecret) throw new Error("La variable JWT_SECRET ou QR_TOKEN_SECRET doit être configurée.");
  const timestamp = Date.now();
  const payload = {
    numero_etudiant: student.numero_etudiant,
    timestamp,
  };
  const signature = crypto
    .createHmac("sha256", signingSecret)
    .update(`${payload.numero_etudiant}:${payload.timestamp}`)
    .digest("hex");

  res.set("Cache-Control", "no-store").json({
    jeton: JSON.stringify({ ...payload, signature }),
    expire_a: timestamp + 30_000,
  });
});

const myRecentAttendance = asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT p.statut, p.date_saisie, p.pointage_debut, p.pointage_fin,
            TO_CHAR(p.pointage_debut, 'HH24:MI') AS heure_debut,
            TO_CHAR(p.pointage_fin, 'HH24:MI') AS heure_fin,
            TO_CHAR(COALESCE(p.pointage_fin, p.pointage_debut), 'HH24:MI') AS heure_scan,
            TO_CHAR(s.date_seance, 'YYYY-MM-DD') AS date_seance,
            c.intitule AS cours_intitule
     FROM PRESENCE p
     JOIN ETUDIANT et ON et.id = p.etudiant_id
     JOIN SEANCE s ON s.id = p.seance_id
     JOIN COURS c ON c.id = s.cours_id
     WHERE et.utilisateur_id = $1
       AND p.statut IN ('present', 'retard', 'depart_anticipe')
       AND COALESCE(p.pointage_fin, p.pointage_debut, p.date_saisie) >= NOW() - INTERVAL '5 minutes'
     ORDER BY COALESCE(p.pointage_fin, p.pointage_debut, p.date_saisie) DESC
     LIMIT 1`,
    [req.user.id],
  );
  res.json({ presence: result.rows[0] || null });
});

const myAttendanceDashboard = asyncHandler(async (req, res) => {
  const [summary, history] = await Promise.all([
    db.query(
      `WITH attendance AS (
         SELECT p.statut, j.statut AS justificatif_statut
         FROM ETUDIANT et
         JOIN PRESENCE p ON p.etudiant_id = et.id
         JOIN SEANCE s ON s.id = p.seance_id AND s.appel_valide = TRUE
         LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
         WHERE et.utilisateur_id = $1
       )
       SELECT COUNT(*)::INTEGER AS nombre_seances,
              COUNT(*) FILTER (WHERE statut = 'present')::INTEGER AS nombre_presents,
              COUNT(*) FILTER (WHERE statut = 'depart_anticipe')::INTEGER AS nombre_depart_anticipes,
              COUNT(*) FILTER (WHERE statut = 'retard')::INTEGER AS nombre_retards,
              COUNT(*) FILTER (WHERE statut = 'absent')::INTEGER AS nombre_absences,
              COUNT(*) FILTER (
                WHERE statut = 'absent' AND justificatif_statut = 'accepte'
              )::INTEGER AS nombre_absences_justifiees,
              COUNT(*) FILTER (
                WHERE statut = 'absent' AND justificatif_statut IS DISTINCT FROM 'accepte'
              )::INTEGER AS nombre_absences_injustifiees,
              COALESCE(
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
              ) AS taux_assiduite
       FROM attendance`,
      [req.user.id],
    ),
    db.query(
      `SELECT p.id, p.statut, p.date_saisie, p.pointage_debut, p.pointage_fin,
              TO_CHAR(p.date_saisie, 'HH24:MI') AS heure_scan,
              TO_CHAR(p.pointage_debut, 'HH24:MI') AS heure_pointage_debut,
              TO_CHAR(p.pointage_fin, 'HH24:MI') AS heure_pointage_fin,
              TO_CHAR(s.date_seance, 'YYYY-MM-DD') AS date_seance,
              s.heure_debut, s.heure_fin, s.salle, s.appel_valide,
              c.id AS cours_id, c.code AS code_cours, c.intitule AS cours_intitule,
              g.nom AS groupe_nom,
              j.statut AS justificatif_statut
       FROM ETUDIANT et
       JOIN PRESENCE p ON p.etudiant_id = et.id
       JOIN SEANCE s ON s.id = p.seance_id AND s.appel_valide = TRUE
       JOIN COURS c ON c.id = s.cours_id
       JOIN GROUPE g ON g.id = c.groupe_id
       LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
       WHERE et.utilisateur_id = $1
       ORDER BY s.date_seance DESC, s.heure_debut DESC
       LIMIT 5`,
      [req.user.id],
    ),
  ]);
  res.json({ resume: summary.rows[0], seances: history.rows });
});

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const myAbsences = asyncHandler(async (req, res) => {
  const { cours_id: courseId, date_debut: startDate, date_fin: endDate } = req.query;
  if (courseId !== undefined && !/^\d+$/.test(courseId)) throw httpError(400, "Le filtre cours_id doit être un nombre.");
  if (startDate && !validDate(startDate)) throw httpError(400, "La date de début doit être une date valide au format AAAA-MM-JJ.");
  if (endDate && !validDate(endDate)) throw httpError(400, "La date de fin doit être une date valide au format AAAA-MM-JJ.");
  if (startDate && endDate && startDate > endDate) throw httpError(400, "La date de début doit précéder la date de fin.");

  const result = await db.query(
    `SELECT p.id, p.statut, p.date_saisie,
            TO_CHAR(s.date_seance, 'YYYY-MM-DD') AS date_seance,
            s.heure_debut, s.heure_fin,
            c.id AS cours_id, c.code AS code_cours, c.intitule AS cours_intitule,
            j.id AS justificatif_id, j.statut AS justificatif_statut,
            j.motif AS justificatif_motif, j.fichier AS justificatif_fichier,
            j.commentaire AS justificatif_commentaire,
            j.date_depot AS justificatif_date_depot,
            j.date_decision AS justificatif_date_decision
     FROM PRESENCE p
     JOIN ETUDIANT et ON et.id = p.etudiant_id
     JOIN SEANCE s ON s.id = p.seance_id
     JOIN COURS c ON c.id = s.cours_id
     LEFT JOIN JUSTIFICATIF j ON j.presence_id = p.id
     WHERE et.utilisateur_id = $1
       AND p.statut IN ('absent', 'retard')
       AND ($2::INTEGER IS NULL OR c.id = $2)
       AND ($3::DATE IS NULL OR s.date_seance >= $3)
       AND ($4::DATE IS NULL OR s.date_seance <= $4)
     ORDER BY s.date_seance DESC, s.heure_debut DESC`,
    [req.user.id, courseId ? Number(courseId) : null, startDate || null, endDate || null],
  );
  res.json({ absences: result.rows });
});

module.exports = {
  myProfile,
  issueQrToken,
  myRecentAttendance,
  myAttendanceDashboard,
  myAbsences,
};
