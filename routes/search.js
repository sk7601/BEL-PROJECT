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
    const q = (req.query.q || "").trim();
    const type = (req.query.type || "").trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(50, Math.max(1, parseInt(req.query.per_page, 10) || 20));
    const offset = (page - 1) * perPage;

    if (!q) return res.json({ success: true, data: [], meta: { total: 0 } });

    const like = `%${q}%`;
    let results = [];

    const searchInc = !type || type === "inc";
    const searchProjects = !type || type === "project";
    const searchDocuments = !type || type === "document";
    const searchUsers = !type || type === "user";

    if (searchInc) {
      const [incRows] = await pool.execute(
        `SELECT i.id, i.inc_number, i.revision, i.description, i.status, i.bel_part_number, i.sap_code, 'inc' AS result_type
         FROM inc_master i
         WHERE i.deleted_at IS NULL AND (i.inc_number LIKE ? OR i.description LIKE ? OR i.bel_part_number LIKE ? OR i.sap_code LIKE ? OR i.keywords LIKE ?)
         ORDER BY i.updated_at DESC LIMIT ?`,
        [like, like, like, like, like, perPage]
      );
      results.push(...incRows.map((r) => ({ ...r, type: "inc", title: `INC #${r.inc_number} Rev ${r.revision}`, subtitle: r.description })));
    }

    if (searchProjects) {
      const [projRows] = await pool.execute(
        `SELECT p.id, p.project_code, p.name, p.description, p.status, p.priority, 'project' AS result_type
         FROM projects p
         WHERE p.deleted_at IS NULL AND (p.project_code LIKE ? OR p.name LIKE ? OR p.description LIKE ?)
         ORDER BY p.updated_at DESC LIMIT ?`,
        [like, like, like, perPage]
      );
      results.push(...projRows.map((r) => ({ ...r, type: "project", title: `${r.project_code} — ${r.name}`, subtitle: r.description })));
    }

    if (searchDocuments) {
      const [docRows] = await pool.execute(
        `SELECT d.id, d.title, d.document_number, d.file_name, d.entity_type, 'document' AS result_type
         FROM documents d
         WHERE d.deleted_at IS NULL AND d.is_current = 1 AND (d.title LIKE ? OR d.document_number LIKE ? OR d.description LIKE ?)
         ORDER BY d.created_at DESC LIMIT ?`,
        [like, like, like, perPage]
      );
      results.push(...docRows.map((r) => ({ ...r, type: "document", title: r.title, subtitle: r.file_name })));
    }

    if (searchUsers) {
      const [userRows] = await pool.execute(
        `SELECT u.id, u.employee_id, u.first_name, u.last_name, u.email, d.name AS department_name, 'user' AS result_type
         FROM users u
         LEFT JOIN departments d ON u.department_id = d.id
         WHERE u.deleted_at IS NULL AND u.is_active = 1 AND (u.employee_id LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)
         ORDER BY u.first_name LIMIT ?`,
        [like, like, like, like, perPage]
      );
      results.push(...userRows.map((r) => ({ ...r, type: "user", title: `${r.first_name} ${r.last_name}`, subtitle: `${r.employee_id} — ${r.department_name || ""}` })));
    }

    const totalCount = results.length;
    results = results.slice(offset, offset + perPage);

    await pool.execute(
      "INSERT INTO search_history (user_id, query, search_type, result_count) VALUES (?, ?, ?, ?)",
      [req.session.user.id, q, type || "all", totalCount]
    ).catch(() => {});

    res.json({
      success: true,
      data: results,
      meta: { page, per_page: perPage, total: totalCount, total_pages: Math.ceil(totalCount / perPage) },
    });
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ success: false, error: { message: "Search failed." } });
  }
}));

router.get("/autocomplete", wrap(async (req, res) => {
  try {
    const q = (req.query.q || "").trim();
    if (!q || q.length < 1) return res.json({ success: true, data: [] });

    const like = `%${q}%`;
    const results = [];

    const [incs] = await pool.execute(
      "SELECT id, inc_number, description FROM inc_master WHERE deleted_at IS NULL AND (inc_number LIKE ? OR description LIKE ?) LIMIT 5",
      [like, like]
    );
    results.push(...incs.map((r) => ({ type: "inc", id: r.id, label: `INC #${r.inc_number}`, description: r.description })));

    const [projects] = await pool.execute(
      "SELECT id, project_code, name FROM projects WHERE deleted_at IS NULL AND (project_code LIKE ? OR name LIKE ?) LIMIT 5",
      [like, like]
    );
    results.push(...projects.map((r) => ({ type: "project", id: r.id, label: `${r.project_code} — ${r.name}` })));

    const [users] = await pool.execute(
      "SELECT id, employee_id, first_name, last_name FROM users WHERE deleted_at IS NULL AND is_active = 1 AND (employee_id LIKE ? OR first_name LIKE ? OR last_name LIKE ?) LIMIT 5",
      [like, like, like]
    );
    results.push(...users.map((r) => ({ type: "user", id: r.id, label: `${r.first_name} ${r.last_name}`, description: r.employee_id })));

    res.json({ success: true, data: results });
  } catch (err) {
    console.error("Autocomplete error:", err);
    res.status(500).json({ success: false, error: { message: "Autocomplete failed." } });
  }
}));

router.get("/recent", wrap(async (req, res) => {
  try {
    const [rows] = await pool.execute(
      "SELECT id, query, search_type, result_count, created_at FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
      [req.session.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Recent searches error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load recent searches." } });
  }
}));

router.delete("/recent", wrap(async (req, res) => {
  try {
    await pool.execute("DELETE FROM search_history WHERE user_id = ?", [req.session.user.id]);
    res.json({ success: true, data: { message: "Recent searches cleared." } });
  } catch (err) {
    console.error("Clear recent error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to clear recent searches." } });
  }
}));

module.exports = router;
