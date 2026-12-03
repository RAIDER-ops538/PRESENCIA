const express = require("express");
const {
  myProfile, issueQrToken, myRecentAttendance, myAttendanceDashboard, myAbsences,
} = require("../controllers/presences.controller");
const { submit } = require("../controllers/justificatifs.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");
const { uploadJustificatif } = require("../middleware/upload.middleware");

const router = express.Router();
router.get("/etudiants/moi/profil", verifierToken, autoriserRoles("etudiant"), myProfile);
router.get("/etudiants/moi/qr", verifierToken, autoriserRoles("etudiant"), issueQrToken);
router.get("/etudiants/moi/qr-token", verifierToken, autoriserRoles("etudiant"), issueQrToken);
router.get("/etudiants/moi/presence-recente", verifierToken, autoriserRoles("etudiant"), myRecentAttendance);
router.get("/etudiants/moi/assiduite", verifierToken, autoriserRoles("etudiant"), myAttendanceDashboard);
router.get("/etudiants/moi/absences", verifierToken, autoriserRoles("etudiant"), myAbsences);
router.post(
  "/presences/:id/justificatif",
  verifierToken,
  autoriserRoles("etudiant"),
  uploadJustificatif,
  submit,
);

module.exports = router;
