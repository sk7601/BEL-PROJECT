const express = require("express");
const pool = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.use(requireAuth);

router.get("/", wrap(async (req, res) => {
  try {
    const userId = req.session.user.id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.per_page, 10) || 20));
    const offset = (page - 1) * perPage;
    const unreadOnly = req.query.unread === "1";

    let where = "WHERE n.user_id = ?";
    const params = [userId];
    if (unreadOnly) {
      where += " AND n.is_read = 0";
    }

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM notifications n ${where}`, params);
    const total = countRows[0].total;

    const [rows] = await pool.execute(
      `SELECT n.* FROM notifications n ${where} ORDER BY n.created_at DESC LIMIT ? OFFSET ?`,
      [...params, perPage, offset]
    );

    const [[unreadRow]] = await pool.execute("SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0", [userId]);

    res.json({
      success: true,
      data: rows,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage), unread_count: unreadRow.count },
    });
  } catch (err) {
    console.error("Notifications list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load notifications." } });
  }
}));

router.post("/:id/read", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const userId = req.session.user.id;

    await pool.execute("UPDATE notifications SET is_read = 1, read_at = NOW() WHERE id = ? AND user_id = ?", [id, userId]);
    res.json({ success: true, data: { message: "Notification marked as read." } });
  } catch (err) {
    console.error("Notification read error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to mark notification as read." } });
  }
}));

router.post("/read-all", wrap(async (req, res) => {
  try {
    const userId = req.session.user.id;
    await pool.execute("UPDATE notifications SET is_read = 1, read_at = NOW() WHERE user_id = ? AND is_read = 0", [userId]);
    res.json({ success: true, data: { message: "All notifications marked as read." } });
  } catch (err) {
    console.error("Notifications read-all error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to mark all notifications as read." } });
  }
}));

module.exports = router;
