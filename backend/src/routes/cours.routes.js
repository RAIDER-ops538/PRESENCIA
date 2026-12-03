const express = require("express");
const { list, create } = require("../controllers/cours.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.get("/", verifierToken, autoriserRoles("enseignant", "administrateur"), list);
router.post("/", verifierToken, autoriserRoles("administrateur"), create);

module.exports = router;
