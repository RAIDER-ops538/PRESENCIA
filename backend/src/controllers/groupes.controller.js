const db = require("../db");
const { asyncHandler, httpError } = require("../utils/http");

const list = asyncHandler(async (_req, res) => {
  const result = await db.query(
    `SELECT g.id, g.nom, g.annee, COUNT(et.id)::INTEGER AS nombre_etudiants
     FROM GROUPE g
     LEFT JOIN ETUDIANT et ON et.groupe_id = g.id
     GROUP BY g.id
     ORDER BY g.annee DESC, g.nom`,
  );
  res.json({ groupes: result.rows });
});

const create = asyncHandler(async (req, res) => {
  const { nom, annee } = req.body || {};
  if (typeof nom !== "string" || !nom.trim() || nom.trim().length > 100) {
    throw httpError(400, "Le nom du groupe est obligatoire et limité à 100 caractères.");
  }
  if (typeof annee !== "string" || !annee.trim() || annee.trim().length > 20) {
    throw httpError(400, "L’année du groupe est obligatoire et limitée à 20 caractères.");
  }

  try {
    const result = await db.query(
      "INSERT INTO GROUPE (nom, annee) VALUES ($1, $2) RETURNING id, nom, annee",
      [nom.trim(), annee.trim()],
    );
    res.status(201).json({ groupe: { ...result.rows[0], nombre_etudiants: 0 } });
  } catch (error) {
    if (error.code === "23505") throw httpError(409, "Un groupe porte déjà ce nom.");
    throw error;
  }
});

module.exports = { list, create };
