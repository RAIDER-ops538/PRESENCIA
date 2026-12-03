const db = require("../db");
const { asyncHandler, httpError, validId } = require("../utils/http");

const listMine = asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT id, presence_id, message, lue, date_envoi
     FROM NOTIFICATION WHERE utilisateur_id = $1
     ORDER BY date_envoi DESC`,
    [req.user.id],
  );
  res.json({ notifications: result.rows });
});

const unreadCount = asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT COUNT(*)::INTEGER AS count
     FROM NOTIFICATION WHERE utilisateur_id = $1 AND lue = FALSE`,
    [req.user.id],
  );
  res.json({ count: result.rows[0].count });
});

const markRead = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) throw httpError(400, "L’identifiant de notification n’est pas valide.");
  const result = await db.query(
    `UPDATE NOTIFICATION SET lue = TRUE
     WHERE id = $1 AND utilisateur_id = $2
     RETURNING id, lue`,
    [Number(req.params.id), req.user.id],
  );
  if (!result.rowCount) throw httpError(404, "Notification introuvable.");
  res.json({ notification: result.rows[0] });
});

const markAllRead = asyncHandler(async (req, res) => {
  const result = await db.query(
    `UPDATE NOTIFICATION SET lue = TRUE
     WHERE utilisateur_id = $1 AND lue = FALSE`,
    [req.user.id],
  );
  res.json({ nombre_lues: result.rowCount });
});

module.exports = { listMine, unreadCount, markRead, markAllRead };
