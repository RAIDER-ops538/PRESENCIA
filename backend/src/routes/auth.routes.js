const express = require("express");
const {
  login, profile, changePassword, registrationGroups, register,
} = require("../controllers/auth.controller");
const { verifierToken } = require("../middleware/auth.middleware");

const router = express.Router();
router.post("/login", login);
router.get("/inscription/groupes", registrationGroups);
router.post("/register", register);
router.post("/inscription", register);
router.get("/profil", verifierToken, profile);
router.patch("/mot-de-passe", verifierToken, changePassword);

module.exports = router;
