const express = require("express");
const { list, decide, download } = require("../controllers/justificatifs.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.get("/", verifierToken, autoriserRoles("administrateur"), list);
router.get("/:id/fichier", verifierToken, download);
router.patch("/:id", verifierToken, autoriserRoles("administrateur"), decide);

module.exports = router;
