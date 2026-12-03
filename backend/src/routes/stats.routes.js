const express = require("express");
const { attendanceByCourse } = require("../controllers/stats.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.get("/presence", verifierToken, autoriserRoles("administrateur"), attendanceByCourse);

module.exports = router;
