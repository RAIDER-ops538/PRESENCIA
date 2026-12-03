const express = require("express");
const {
  list, create, deactivate, setActive, validateTeacher,
} = require("../controllers/utilisateurs.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.use(verifierToken, autoriserRoles("administrateur"));
router.get("/", list);
router.post("/", create);
router.patch("/:id/actif", setActive);
router.patch("/:id/desactiver", deactivate);
router.patch("/:id/validation", validateTeacher);

module.exports = router;
