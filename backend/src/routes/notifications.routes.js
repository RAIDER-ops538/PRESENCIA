const express = require("express");
const {
  listMine, unreadCount, markRead, markAllRead,
} = require("../controllers/notifications.controller");
const { verifierToken, autoriserRoles } = require("../middleware/auth.middleware");

const router = express.Router();
router.use(verifierToken, autoriserRoles("etudiant"));
router.get("/non-lues/count", unreadCount);
router.get("/", listMine);
router.patch("/lues", markAllRead);
router.patch("/:id/lue", markRead);

module.exports = router;
