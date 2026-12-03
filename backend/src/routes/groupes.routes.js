const express = require("express");
const { list, create } = require("../controllers/groupes.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.get("/", verifierToken, autoriserRoles("administrateur"), list);
router.post("/", verifierToken, autoriserRoles("administrateur"), create);

module.exports = router;
