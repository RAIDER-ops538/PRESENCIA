const db = require("../db");
const { asyncHandler, httpError, validId } = require("../utils/http");

const list = asyncHandler(async (req, res) => {
  const teacherUserId = req.user.role === "enseignant" ? req.user.id : null;
  const result = await db.query(
    `SELECT c.id, c.code, c.intitule, c.groupe_id, g.nom AS groupe_nom,
            e.id AS enseignant_id, uu.nom AS enseignant_nom, uu.prenom AS enseignant_prenom,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', s.id,
                  'date_seance', s.date_seance,
                  'heure_debut', s.heure_debut,
                  'heure_fin', s.heure_fin,
                  'salle', s.salle,
                  'appel_valide', s.appel_valide
                ) ORDER BY s.date_seance, s.heure_debut
              ) FILTER (WHERE s.id IS NOT NULL),
              '[]'::json
            ) AS seances
     FROM COURS c
     JOIN ENSEIGNANT e ON e.id = c.enseignant_id
     JOIN UTILISATEUR uu ON uu.id = e.utilisateur_id
     JOIN GROUPE g ON g.id = c.groupe_id
     LEFT JOIN SEANCE s ON s.cours_id = c.id
     WHERE ($1::INTEGER IS NULL OR e.utilisateur_id = $1)
     GROUP BY c.id, c.code, c.intitule, c.groupe_id, g.nom,
              e.id, uu.nom, uu.prenom
     ORDER BY c.code`,
    [teacherUserId],
  );
  res.json({ cours: result.rows });
});

const create = asyncHandler(async (req, res) => {
  const { code, intitule: title, enseignant_id: teacherId, groupe_id: groupId } = req.body || {};
  if (typeof code !== "string" || !code.trim() || code.trim().length > 30) {
    throw httpError(400, "Le code du cours est obligatoire et limité à 30 caractères.");
  }
  if (typeof title !== "string" || !title.trim() || title.trim().length > 150) {
    throw httpError(400, "L’intitulé du cours est obligatoire et limité à 150 caractères.");
  }
  if (!validId(teacherId) || !validId(groupId)) {
    throw httpError(400, "Un enseignant et un groupe valides sont obligatoires.");
  }

  try {
    const result = await db.query(
      `INSERT INTO COURS (code, intitule, enseignant_id, groupe_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, code, intitule, enseignant_id, groupe_id`,
      [code.trim(), title.trim(), Number(teacherId), Number(groupId)],
    );
    res.status(201).json({ cours: result.rows[0] });
  } catch (error) {
    if (error.code === "23505") throw httpError(409, "Un cours utilise déjà ce code.");
    if (error.code === "23503") throw httpError(400, "L’enseignant ou le groupe indiqué n’existe pas.");
    throw error;
  }
});

module.exports = { list, listMine: list, create };
