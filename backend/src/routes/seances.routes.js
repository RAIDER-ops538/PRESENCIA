const express = require("express");
const {
  listAll, create, students, scanStudent, recordAttendance,
} = require("../controllers/seances.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.get("/", verifierToken, autoriserRoles("administrateur"), listAll);
router.post("/", verifierToken, autoriserRoles("administrateur"), create);
router.use(verifierToken, autoriserRoles("enseignant"));
router.get("/:id/etudiants", students);
router.post("/:id/scanner", scanStudent);
router.post("/:id/scan", scanStudent);
router.post("/:id/appel", recordAttendance);

module.exports = router;
