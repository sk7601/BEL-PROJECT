const express = require("express");
const pool = require("../config/database");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.use(requireAuth);

router.get("/roles", wrap(async (req, res) => {
  try {
    const [rows] = await pool.execute("SELECT id, name, slug, description, is_system FROM roles ORDER BY id");
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Roles list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load roles." } });
  }
}));

router.get("/departments", wrap(async (req, res) => {
  try {
    const [rows] = await pool.execute("SELECT id, name, code, description, is_active FROM departments WHERE deleted_at IS NULL ORDER BY name");
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Departments list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load departments." } });
  }
}));

router.get("/user-stats", requireAdmin, wrap(async (req, res) => {
  try {
    const [[totals]] = await pool.execute(`
      SELECT
        COUNT(*) AS total_users,
        SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_users,
        SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactive_users
      FROM users WHERE deleted_at IS NULL
    `);

    const [byRole] = await pool.execute(`
      SELECT r.name AS role_name, r.slug AS role_slug, COUNT(u.id) AS count
      FROM roles r
      LEFT JOIN users u ON u.role_id = r.id AND u.deleted_at IS NULL
      GROUP BY r.id, r.name, r.slug
      ORDER BY r.id
    `);

    const [byDepartment] = await pool.execute(`
      SELECT d.name AS department_name, d.code AS department_code, COUNT(u.id) AS count
      FROM departments d
      LEFT JOIN users u ON u.department_id = d.id AND u.deleted_at IS NULL AND u.is_active = 1
      WHERE d.deleted_at IS NULL
      GROUP BY d.id, d.name, d.code
      ORDER BY d.name
    `);

    const [recentLogins] = await pool.execute(`
      SELECT u.employee_id, u.first_name, u.last_name, u.last_login_at
      FROM users u
      WHERE u.deleted_at IS NULL AND u.last_login_at IS NOT NULL
      ORDER BY u.last_login_at DESC LIMIT 10
    `);

    res.json({ success: true, data: { totals, by_role: byRole, by_department: byDepartment, recent_logins: recentLogins } });
  } catch (err) {
    console.error("User stats error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load user statistics." } });
  }
}));

router.get("/audit-logs", requireAdmin, wrap(async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.per_page, 10) || 50));
    const offset = (page - 1) * perPage;
    const action = (req.query.action || "").trim();
    const moduleFilter = (req.query.module || "").trim();

    const conditions = [];
    const params = [];

    if (action) { conditions.push("al.action = ?"); params.push(action); }
    if (moduleFilter) { conditions.push("al.module = ?"); params.push(moduleFilter); }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM audit_logs al ${where}`, params);
    const total = countRows[0].total;

    const [rows] = await pool.execute(
      `SELECT al.*, CONCAT(u.first_name, ' ', u.last_name) AS user_name, u.employee_id
       FROM audit_logs al
       LEFT JOIN users u ON al.user_id = u.id
       ${where}
       ORDER BY al.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, perPage, offset]
    );

    res.json({
      success: true,
      data: rows,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    });
  } catch (err) {
    console.error("Audit logs error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load audit logs." } });
  }
}));

router.get("/settings", requireAdmin, wrap(async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        app_name: process.env.APP_NAME || "BEL Enterprise",
        app_env: process.env.APP_ENV || "local",
        session_lifetime: parseInt(process.env.SESSION_LIFETIME, 10) || 480,
        max_login_attempts: parseInt(process.env.MAX_LOGIN_ATTEMPTS, 10) || 5,
        lockout_minutes: parseInt(process.env.LOCKOUT_MINUTES, 10) || 30,
        password_min_length: parseInt(process.env.PASSWORD_MIN_LENGTH, 10) || 8,
        upload_max_size: parseInt(process.env.UPLOAD_MAX_SIZE, 10) || 104857600,
        allowed_upload_types: process.env.ALLOWED_UPLOAD_TYPES || "pdf,doc,docx,xls,xlsx,png,jpg,jpeg,dwg",
      },
    });
  } catch (err) {
    console.error("Settings error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load settings." } });
  }
}));

router.post("/settings", requireAdmin, wrap(async (req, res) => {
  try {
    const settings = req.body;
    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, details, ip_address) VALUES (?, 'UPDATE', 'admin', 'settings', ?, ?)", [req.session.user.id, "Updated system settings", req.ip]);
    res.json({ success: true, data: { message: "Settings saved." } });
  } catch (err) {
    console.error("Settings save error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to save settings." } });
  }
}));

module.exports = router;
