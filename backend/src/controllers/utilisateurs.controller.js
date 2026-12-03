const bcrypt = require("bcryptjs");
const { randomUUID } = require("node:crypto");
const db = require("../db");
const { asyncHandler, httpError, validId } = require("../utils/http");

const list = asyncHandler(async (_req, res) => {
  const result = await db.query(
    `SELECT u.id, u.nom, u.prenom, u.email, u.role, u.actif, u.statut_validation, u.date_creation,
            et.numero_etudiant, g.nom AS groupe_nom,
            en.id AS enseignant_id, en.departement
     FROM UTILISATEUR u
     LEFT JOIN ETUDIANT et ON et.utilisateur_id = u.id
     LEFT JOIN GROUPE g ON g.id = et.groupe_id
     LEFT JOIN ENSEIGNANT en ON en.utilisateur_id = u.id
     ORDER BY u.nom, u.prenom`,
  );
  res.json({ utilisateurs: result.rows });
});

const create = asyncHandler(async (req, res) => {
  const {
    nom, prenom, email, mot_de_passe: password, role,
    groupe_id: groupId, numero_etudiant: studentNumber, departement: department,
  } = req.body || {};

  if (![nom, prenom, email, password].every((value) => typeof value === "string" && value.trim())) {
    throw httpError(400, "Le nom, le prénom, l’e-mail et le mot de passe sont obligatoires.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw httpError(400, "L’adresse e-mail n’est pas valide.");
  }
  if (password.length < 8) throw httpError(400, "Le mot de passe doit contenir au moins 8 caractères.");
  if (!["etudiant", "enseignant", "administrateur"].includes(role)) {
    throw httpError(400, "Le rôle demandé n’est pas valide.");
  }
  if (role === "etudiant" && (!validId(groupId) || typeof studentNumber !== "string" || !studentNumber.trim())) {
    throw httpError(400, "Un groupe et un numéro étudiant sont requis pour ce profil.");
  }
  if (role === "enseignant" && (typeof department !== "string" || !department.trim())) {
    throw httpError(400, "Le département est requis pour ce profil.");
  }

  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    const hashedPassword = await bcrypt.hash(password, 12);
    const inserted = await client.query(
      `INSERT INTO UTILISATEUR (nom, prenom, email, mot_de_passe_hache, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, nom, prenom, email, role, actif, date_creation`,
      [nom.trim(), prenom.trim(), email.trim().toLowerCase(), hashedPassword, role],
    );
    const user = inserted.rows[0];

    if (role === "etudiant") {
      await client.query(
        "INSERT INTO ETUDIANT (utilisateur_id, groupe_id, numero_etudiant, qr_token) VALUES ($1, $2, $3, $4)",
        [user.id, Number(groupId), studentNumber.trim(), randomUUID()],
      );
    } else if (role === "enseignant") {
      await client.query(
        "INSERT INTO ENSEIGNANT (utilisateur_id, departement) VALUES ($1, $2)",
        [user.id, department.trim()],
      );
    }

    await client.query("COMMIT");
    res.status(201).json({ utilisateur: user });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") throw httpError(409, "Un utilisateur ou un numéro étudiant utilise déjà ces informations.");
    if (error.code === "23503") throw httpError(400, "Le groupe indiqué n’existe pas.");
    throw error;
  } finally {
    client.release();
  }
});

const deactivate = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant utilisateur n’est pas valide.");
  if (Number(req.params.id) === req.user.id) throw httpError(400, "Vous ne pouvez pas désactiver votre propre compte.");
  const result = await db.query(
    "UPDATE UTILISATEUR SET actif = FALSE WHERE id = $1 RETURNING id, actif",
    [Number(req.params.id)],
  );
  if (!result.rowCount) throw httpError(404, "Utilisateur introuvable.");
  res.json({ utilisateur: result.rows[0] });
});

const setActive = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant utilisateur n’est pas valide.");
  if (typeof req.body?.actif !== "boolean") throw httpError(400, "L’état du compte doit être vrai ou faux.");
  if (!req.body.actif && Number(req.params.id) === req.user.id) {
    throw httpError(400, "Vous ne pouvez pas désactiver votre propre compte.");
  }
  const result = await db.query(
    "UPDATE UTILISATEUR SET actif = $1 WHERE id = $2 RETURNING id, actif",
    [req.body.actif, Number(req.params.id)],
  );
  if (!result.rowCount) throw httpError(404, "Utilisateur introuvable.");
  res.json({ utilisateur: result.rows[0] });
});

const validateTeacher = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant utilisateur n’est pas valide.");
  const userId = Number(req.params.id);
  const result = await db.query(
    `UPDATE UTILISATEUR
     SET statut_validation = 'valide', actif = TRUE
     WHERE id = $1 AND role = 'enseignant' AND statut_validation = 'en_attente'
     RETURNING id, statut_validation, actif`,
    [userId],
  );
  if (result.rowCount) {
    res.json({ utilisateur: result.rows[0] });
    return;
  }
  const existing = await db.query(
    "SELECT id, role, statut_validation, actif FROM UTILISATEUR WHERE id = $1",
    [userId],
  );
  if (!existing.rowCount) throw httpError(404, "Utilisateur introuvable.");
  if (existing.rows[0].role !== "enseignant") throw httpError(400, "Seul un compte enseignant peut être validé.");
  res.json({ utilisateur: existing.rows[0] });
});

module.exports = { list, create, deactivate, setActive, validateTeacher };
