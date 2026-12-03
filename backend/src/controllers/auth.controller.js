const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { asyncHandler, httpError, validId } = require("../utils/http");
const { secret } = require("../middleware/auth.middleware");

const registrationGroups = asyncHandler(async (_req, res) => {
  const result = await db.query(
    "SELECT id, nom, annee FROM GROUPE ORDER BY annee DESC, nom",
  );
  res.json({ groupes: result.rows });
});

const register = asyncHandler(async (req, res) => {
  const {
    nom, prenom, email, mot_de_passe: password, role,
    groupe_id: groupId, numero_etudiant: studentNumber, departement: department,
  } = req.body || {};
  const requiredText = [nom, prenom, email, password];
  if (!requiredText.every((value) => typeof value === "string" && value.trim())) {
    throw httpError(400, "Le nom, le prénom, l’e-mail et le mot de passe sont obligatoires.");
  }
  if (typeof role !== "string" || !["etudiant", "enseignant"].includes(role)) {
    throw httpError(400, "L’inscription est réservée aux étudiants et aux enseignants.");
  }
  if (nom.trim().length > 100 || prenom.trim().length > 100) {
    throw httpError(400, "Le nom et le prénom sont limités à 100 caractères.");
  }
  if (email.trim().length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw httpError(400, "L’adresse e-mail n’est pas valide.");
  }
  if (password.length < 8) throw httpError(400, "Le mot de passe doit contenir au moins 8 caractères.");

  if (role === "etudiant") {
    if (!validId(groupId) || typeof studentNumber !== "string" || !studentNumber.trim()) {
      throw httpError(400, "La classe et le matricule officiel sont obligatoires pour un étudiant.");
    }
    if (studentNumber.trim().length > 50) throw httpError(400, "Le matricule est limité à 50 caractères.");
  } else if (typeof department !== "string" || !department.trim() || department.trim().length > 100) {
    throw httpError(400, "Le département est obligatoire et limité à 100 caractères.");
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    const validationStatus = role === "enseignant" ? "en_attente" : "valide";
    const active = role === "etudiant";
    const inserted = await client.query(
      `INSERT INTO UTILISATEUR
         (nom, prenom, email, mot_de_passe_hache, role, actif, statut_validation)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, nom, prenom, email, role, actif, statut_validation`,
      [nom.trim(), prenom.trim(), email.trim().toLowerCase(), hashedPassword, role, active, validationStatus],
    );
    const user = inserted.rows[0];

    if (role === "etudiant") {
      await client.query(
        "INSERT INTO ETUDIANT (utilisateur_id, groupe_id, numero_etudiant) VALUES ($1, $2, $3)",
        [user.id, Number(groupId), studentNumber.trim()],
      );
    } else {
      await client.query(
        "INSERT INTO ENSEIGNANT (utilisateur_id, departement) VALUES ($1, $2)",
        [user.id, department.trim()],
      );
    }

    await client.query("COMMIT");
    res.status(201).json({
      utilisateur: user,
      message: role === "enseignant"
        ? "Votre demande de compte enseignant a bien été enregistrée et est en attente de validation par l'administration."
        : "Votre compte étudiant est créé. Votre carte QR est prête.",
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") throw httpError(409, "Cette adresse e-mail ou ce matricule est déjà utilisé.");
    if (error.code === "23503") throw httpError(400, "La classe sélectionnée n’existe plus.");
    throw error;
  } finally {
    client.release();
  }
});

const login = asyncHandler(async (req, res) => {
  const { email, mot_de_passe: password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    throw httpError(400, "L’adresse e-mail et le mot de passe sont obligatoires.");
  }

  const result = await db.query(
    `SELECT id, nom, prenom, email, mot_de_passe_hache, role, actif, statut_validation
     FROM UTILISATEUR WHERE LOWER(email) = LOWER($1)`,
    [email.trim()],
  );
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.mot_de_passe_hache))) {
    throw httpError(401, "Adresse e-mail ou mot de passe incorrect.");
  }
  if (user.statut_validation === "en_attente") {
    throw httpError(403, "Votre compte enseignant est en attente de validation par l’administration.");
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

module.exports = { login, profile, changePassword, registrationGroups, register };
