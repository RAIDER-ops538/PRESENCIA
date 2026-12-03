const express = require("express");
const { attendanceByCourse, attendanceMatrix } = require("../controllers/stats.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.get("/presence", verifierToken, autoriserRoles("administrateur"), attendanceByCourse);
router.get("/matrice", verifierToken, autoriserRoles("administrateur"), attendanceMatrix);

module.exports = router;
