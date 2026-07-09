const express = require("express");
const pool = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.use(requireAuth);

router.get("/dashboard", wrap(async (req, res) => {
  try {
    const [[projectStats]] = await pool.execute(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'planning' THEN 1 ELSE 0 END) AS planning,
        SUM(CASE WHEN status = 'on_hold' THEN 1 ELSE 0 END) AS on_hold,
        COALESCE(AVG(progress), 0) AS avg_progress,
        COALESCE(SUM(budget), 0) AS total_budget,
        COALESCE(SUM(budget_spent), 0) AS total_spent
      FROM projects WHERE deleted_at IS NULL
    `);

    const [[incStats]] = await pool.execute(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'pending_approval' THEN 1 ELSE 0 END) AS pending_approval,
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft
      FROM inc_master WHERE deleted_at IS NULL
    `);

    const [[userStats]] = await pool.execute(`
      SELECT COUNT(*) AS total, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active
      FROM users WHERE deleted_at IS NULL
    `);

    const [[approvalStats]] = await pool.execute(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
        SUM(CASE WHEN status IN ('submitted', 'pending_approval') THEN 1 ELSE 0 END) AS pending
      FROM approval_requests WHERE deleted_at IS NULL
    `);

    const [recentProjects] = await pool.execute(
      "SELECT id, project_code, name, status, progress FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5"
    );

    const [recentIncs] = await pool.execute(
      "SELECT id, inc_number, revision, description, status FROM inc_master WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5"
    );

    res.json({
      success: true,
      data: {
        projects: projectStats,
        inc: incStats,
        users: userStats,
        approvals: approvalStats,
        recent_projects: recentProjects,
        recent_incs: recentIncs,
      },
    });
  } catch (err) {
    console.error("Report dashboard error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load dashboard report." } });
  }
}));

router.get("/projects", wrap(async (req, res) => {
  try {
    const [byStatus] = await pool.execute(`
      SELECT status, COUNT(*) AS count FROM projects WHERE deleted_at IS NULL GROUP BY status ORDER BY status
    `);

    const [byDepartment] = await pool.execute(`
      SELECT d.name AS department, d.code, COUNT(p.id) AS count, COALESCE(AVG(p.progress), 0) AS avg_progress
      FROM departments d
      LEFT JOIN projects p ON p.department_id = d.id AND p.deleted_at IS NULL
      WHERE d.deleted_at IS NULL
      GROUP BY d.id, d.name, d.code
      HAVING count > 0
      ORDER BY count DESC
    `);

    const [byPriority] = await pool.execute(`
      SELECT priority, COUNT(*) AS count FROM projects WHERE deleted_at IS NULL GROUP BY priority ORDER BY FIELD(priority, 'critical', 'high', 'medium', 'low')
    `);

    const budgetSummary = await pool.execute(`
      SELECT COALESCE(SUM(budget), 0) AS total_budget, COALESCE(SUM(budget_spent), 0) AS total_spent
      FROM projects WHERE deleted_at IS NULL
    `);

    res.json({
      success: true,
      data: {
        by_status: byStatus,
        by_department: byDepartment,
        by_priority: byPriority,
        budget: budgetSummary[0][0],
      },
    });
  } catch (err) {
    console.error("Report projects error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load project report." } });
  }
}));

router.get("/inc", wrap(async (req, res) => {
  try {
    const [byStatus] = await pool.execute(`
      SELECT status, COUNT(*) AS count FROM inc_master WHERE deleted_at IS NULL GROUP BY status ORDER BY status
    `);

    const [byFsc] = await pool.execute(`
      SELECT f.fsc_code, f.description, COUNT(i.id) AS count
      FROM fsc_master f
      LEFT JOIN inc_master i ON i.fsc_id = f.id AND i.deleted_at IS NULL
      WHERE f.deleted_at IS NULL
      GROUP BY f.id, f.fsc_code, f.description
      HAVING count > 0
      ORDER BY count DESC
    `);

    const [byVendor] = await pool.execute(`
      SELECT v.vendor_name, COUNT(i.id) AS count
      FROM vendors v
      LEFT JOIN inc_master i ON i.vendor_id = v.id AND i.deleted_at IS NULL
      WHERE v.deleted_at IS NULL
      GROUP BY v.id, v.vendor_name
      HAVING count > 0
      ORDER BY count DESC
    `);

    res.json({
      success: true,
      data: { by_status: byStatus, by_fsc: byFsc, by_vendor: byVendor },
    });
  } catch (err) {
    console.error("Report INC error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load INC report." } });
  }
}));

router.get("/excel/export", wrap(async (req, res) => {
  try {
    const type = (req.query.type || "projects").trim();
    let data = [];

    if (type === "projects") {
      const [rows] = await pool.execute(`
        SELECT p.project_code, p.name, p.status, p.priority, p.progress, p.budget, p.budget_spent,
               p.start_date, p.end_date, d.name AS department,
               CONCAT(m.first_name, ' ', m.last_name) AS manager
        FROM projects p
        LEFT JOIN departments d ON p.department_id = d.id
        LEFT JOIN users m ON p.manager_id = m.id
        WHERE p.deleted_at IS NULL ORDER BY p.project_code
      `);
      data = rows;
    } else if (type === "inc") {
      const [rows] = await pool.execute(`
        SELECT i.inc_number, i.revision, i.description, i.status, i.bel_part_number, i.sap_code,
               f.fsc_code, c.clql_code, v.vendor_name
        FROM inc_master i
        LEFT JOIN fsc_master f ON i.fsc_id = f.id
        LEFT JOIN clql_master c ON i.clql_id = c.id
        LEFT JOIN vendors v ON i.vendor_id = v.id
        WHERE i.deleted_at IS NULL ORDER BY i.inc_number
      `);
      data = rows;
    } else if (type === "users") {
      const [rows] = await pool.execute(`
        SELECT u.employee_id, CONCAT(u.first_name, ' ', u.last_name) AS name, u.email,
               r.name AS role, d.name AS department, u.is_active, u.last_login_at
        FROM users u
        LEFT JOIN roles r ON u.role_id = r.id
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE u.deleted_at IS NULL ORDER BY u.employee_id
      `);
      data = rows;
    }

    res.json({ success: true, data, meta: { type, exported_at: new Date().toISOString(), count: data.length } });
  } catch (err) {
    console.error("Export error:", err);
    res.status(500).json({ success: false, error: { message: "Export failed." } });
  }
}));

router.get("/pdf/export", wrap(async (req, res) => {
  try {
    const type = (req.query.type || "dashboard").trim();
    let reportData = {};

    if (type === "dashboard" || type === "projects") {
      const [rows] = await pool.execute(`
        SELECT project_code, name, status, priority, progress, budget
        FROM projects WHERE deleted_at IS NULL ORDER BY project_code
      `);
      reportData = { type, projects: rows, generated_at: new Date().toISOString() };
    } else if (type === "inc") {
      const [rows] = await pool.execute(`
        SELECT inc_number, revision, description, status, bel_part_number, sap_code
        FROM inc_master WHERE deleted_at IS NULL ORDER BY inc_number
      `);
      reportData = { type, incs: rows, generated_at: new Date().toISOString() };
    }

    res.json({ success: true, data: reportData });
  } catch (err) {
    console.error("PDF export error:", err);
    res.status(500).json({ success: false, error: { message: "PDF export failed." } });
  }
}));

module.exports = router;
