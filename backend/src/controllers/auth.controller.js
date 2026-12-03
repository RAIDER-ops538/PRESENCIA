const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { asyncHandler, httpError } = require("../utils/http");
const { secret } = require("../middleware/auth.middleware");

const login = asyncHandler(async (req, res) => {
  const { email, mot_de_passe: password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    throw httpError(400, "L’adresse e-mail et le mot de passe sont obligatoires.");
  }

  const result = await db.query(
    `SELECT id, nom, prenom, email, mot_de_passe_hache, role, actif
     FROM UTILISATEUR WHERE LOWER(email) = LOWER($1)`,
    [email.trim()],
  );
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.mot_de_passe_hache))) {
    throw httpError(401, "Adresse e-mail ou mot de passe incorrect.");
  }
  if (!user.actif) throw httpError(403, "Compte désactivé.");

  const utilisateur = {
    id: user.id,
    nom: user.nom,
    prenom: user.prenom,
    email: user.email,
    role: user.role,
  };
  const token = jwt.sign(
    { id: user.id, role: user.role },
    secret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || "8h" },
  );
  res.json({ token, utilisateur });
});

const profile = asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT u.id, u.nom, u.prenom, u.email, u.role,
            et.numero_etudiant, g.nom AS groupe_nom, en.departement
     FROM UTILISATEUR u
     LEFT JOIN ETUDIANT et ON et.utilisateur_id = u.id
     LEFT JOIN GROUPE g ON g.id = et.groupe_id
     LEFT JOIN ENSEIGNANT en ON en.utilisateur_id = u.id
     WHERE u.id = $1`,
    [req.user.id],
  );
  if (!result.rows[0]) throw httpError(404, "Profil introuvable.");
  res.json({ utilisateur: result.rows[0] });
});

const changePassword = asyncHandler(async (req, res) => {
  const { ancien_mot_de_passe: oldPassword, nouveau_mot_de_passe: newPassword } = req.body || {};
  if (typeof oldPassword !== "string" || !oldPassword || typeof newPassword !== "string") {
    throw httpError(400, "Les mots de passe actuel et nouveau sont obligatoires.");
  }
  if (newPassword.length < 8) {
    throw httpError(400, "Le nouveau mot de passe doit contenir au moins 8 caractères.");
  }

  const result = await db.query(
    "SELECT mot_de_passe_hache FROM UTILISATEUR WHERE id = $1",
    [req.user.id],
  );
  if (!result.rows[0]) throw httpError(404, "Compte introuvable.");
  const passwordMatches = await bcrypt.compare(oldPassword, result.rows[0].mot_de_passe_hache);
  if (!passwordMatches) throw httpError(400, "Le mot de passe actuel est incorrect.");

  const hashedPassword = await bcrypt.hash(newPassword, 12);
  await db.query(
    "UPDATE UTILISATEUR SET mot_de_passe_hache = $1 WHERE id = $2",
    [hashedPassword, req.user.id],
  );
  res.json({ message: "Le mot de passe a été modifié." });
});

module.exports = { login, profile, changePassword };
