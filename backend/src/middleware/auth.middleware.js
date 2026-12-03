const jwt = require("jsonwebtoken");
const db = require("../db");
const { asyncHandler } = require("../utils/http");

function secret() {
  if (!process.env.JWT_SECRET) throw new Error("La variable JWT_SECRET doit être configurée.");
  return process.env.JWT_SECRET;
}

const verifierToken = asyncHandler(async (req, res, next) => {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ message: "Authentification requise." });
  }

  let claims;
  try {
    claims = jwt.verify(match[1], secret());
  } catch {
    return res.status(401).json({ message: "Votre session est invalide ou expirée." });
  }

  const result = await db.query(
    "SELECT id, nom, prenom, email, role, actif FROM UTILISATEUR WHERE id = $1",
    [claims.id],
  );
  const user = result.rows[0];
  if (!user) return res.status(401).json({ message: "Compte introuvable." });
  if (!user.actif) return res.status(403).json({ message: "Compte désactivé." });
  req.user = user;
  next();
});

function autoriserRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Vous n’avez pas les droits nécessaires." });
    }
    next();
  };
}

module.exports = {
  verifierToken,
  autoriserRoles,
  authenticate: verifierToken,
  authorize: autoriserRoles,
  secret,
};
