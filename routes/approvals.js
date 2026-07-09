const express = require("express");
const pool = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.use(requireAuth);

router.get("/stats/pending", wrap(async (req, res) => {
  try {
    const userId = req.session.user.id;
    const userRole = req.session.user.role;

    let countSql = "SELECT COUNT(*) AS count FROM approval_requests WHERE deleted_at IS NULL AND status IN ('submitted', 'pending_approval')";

    if (userRole === "approver") {
      countSql += " AND (approver_id = ? OR approver_id IS NULL)";
      const [rows] = await pool.execute(countSql, [userId]);
      return res.json({ success: true, data: { count: rows[0].count } });
    }

    if (userRole === "engineer") {
      countSql += " AND (engineer_id = ? OR engineer_id IS NULL)";
      const [rows] = await pool.execute(countSql, [userId]);
      return res.json({ success: true, data: { count: rows[0].count } });
    }

    const [rows] = await pool.execute(countSql);
    res.json({ success: true, data: { count: rows[0].count } });
  } catch (err) {
    console.error("Approval pending count error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load pending count." } });
  }
}));

router.get("/", wrap(async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.per_page, 10) || 20));
    const offset = (page - 1) * perPage;
    const status = (req.query.status || "").trim();
    const entityType = (req.query.entity_type || "").trim();

    const conditions = ["ar.deleted_at IS NULL"];
    const params = [];

    if (status) { conditions.push("ar.status = ?"); params.push(status); }
    if (entityType) { conditions.push("ar.entity_type = ?"); params.push(entityType); }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM approval_requests ar ${where}`, params);
    const total = countRows[0].total;

    const [rows] = await pool.execute(
      `SELECT ar.*, CONCAT(sub.first_name, ' ', sub.last_name) AS submitted_by_name, sub.employee_id AS submitted_by_employee,
              CONCAT(eng.first_name, ' ', eng.last_name) AS engineer_name,
              CONCAT(appr.first_name, ' ', appr.last_name) AS approver_name
       FROM approval_requests ar
       LEFT JOIN users sub ON ar.submitted_by = sub.id
       LEFT JOIN users eng ON ar.engineer_id = eng.id
       LEFT JOIN users appr ON ar.approver_id = appr.id
       ${where}
       ORDER BY ar.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, perPage, offset]
    );

    res.json({
      success: true,
      data: rows,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    });
  } catch (err) {
    console.error("Approvals list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load approvals." } });
  }
}));

router.post("/", wrap(async (req, res) => {
  try {
    const { title, description, entity_type, entity_id, inc_id, priority } = req.body;
    if (!title) return res.status(400).json({ success: false, error: { message: "Title is required." } });

    const countResult = await pool.execute("SELECT COUNT(*) AS c FROM approval_requests");
    const count = countResult[0][0].c + 1;
    const requestNumber = `APR-${String(count).padStart(5, "0")}`;

    const [result] = await pool.execute(
      `INSERT INTO approval_requests (request_number, entity_type, entity_id, inc_id, title, description, priority, submitted_by, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft')`,
      [requestNumber, entity_type || "inc", entity_id || null, inc_id || null, title, description || null, priority || "medium", req.session.user.id]
    );

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'CREATE', 'approval', 'approval_request', ?, ?, ?)", [req.session.user.id, result.insertId, `Created approval request ${requestNumber}`, req.ip]);

    const [created] = await pool.execute("SELECT * FROM approval_requests WHERE id = ?", [result.insertId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("Approval create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create approval request." } });
  }
}));

router.get("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT ar.*, CONCAT(sub.first_name, ' ', sub.last_name) AS submitted_by_name,
              CONCAT(eng.first_name, ' ', eng.last_name) AS engineer_name,
              CONCAT(apr.first_name, ' ', apr.last_name) AS approver_name
       FROM approval_requests ar
       LEFT JOIN users sub ON ar.submitted_by = sub.id
       LEFT JOIN users eng ON ar.engineer_id = eng.id
       LEFT JOIN users apr ON ar.approver_id = apr.id
       WHERE ar.id = ? AND ar.deleted_at IS NULL`,
      [id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { message: "Approval request not found." } });

    const [history] = await pool.execute(
      `SELECT ah.*, CONCAT(u.first_name, ' ', u.last_name) AS acted_by_name
       FROM approval_history ah
       LEFT JOIN users u ON ah.acted_by = u.id
       WHERE ah.approval_id = ?
       ORDER BY ah.acted_at DESC`,
      [id]
    );

    res.json({ success: true, data: { ...rows[0], history } });
  } catch (err) {
    console.error("Approval detail error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load approval." } });
  }
}));

router.post("/:id/submit", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [existing] = await pool.execute("SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Approval request not found." } });
    if (existing[0].status !== "draft" && existing[0].status !== "rejected" && existing[0].status !== "modified") {
      return res.status(400).json({ success: false, error: { message: "Only draft, rejected, or modified requests can be submitted." } });
    }

    const comments = req.body.comments || null;
    await pool.execute("UPDATE approval_requests SET status = 'submitted', submitted_at = NOW() WHERE id = ?", [id]);
    await pool.execute(
      "INSERT INTO approval_history (approval_id, from_status, to_status, action, comments, acted_by) VALUES (?, ?, 'submitted', 'submit', ?, ?)",
      [id, existing[0].status, comments, req.session.user.id]
    );

    res.json({ success: true, data: { message: "Request submitted for review." } });
  } catch (err) {
    console.error("Approval submit error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to submit request." } });
  }
}));

router.post("/:id/review", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [existing] = await pool.execute("SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Approval request not found." } });
    if (existing[0].status !== "submitted") {
      return res.status(400).json({ success: false, error: { message: "Only submitted requests can be reviewed." } });
    }

    const comments = req.body.comments || null;
    await pool.execute("UPDATE approval_requests SET status = 'engineer_review', engineer_id = ?, engineer_reviewed_at = NOW() WHERE id = ?", [req.session.user.id, id]);
    await pool.execute(
      "INSERT INTO approval_history (approval_id, from_status, to_status, action, comments, acted_by) VALUES (?, ?, 'engineer_review', 'review', ?, ?)",
      [id, existing[0].status, comments, req.session.user.id]
    );

    res.json({ success: true, data: { message: "Request moved to engineer review." } });
  } catch (err) {
    console.error("Approval review error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to review request." } });
  }
}));

router.post("/:id/approve", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [existing] = await pool.execute("SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Approval request not found." } });

    const comments = req.body.comments || null;
    await pool.execute("UPDATE approval_requests SET status = 'approved', approver_id = ?, decided_at = NOW() WHERE id = ?", [req.session.user.id, id]);
    await pool.execute(
      "INSERT INTO approval_history (approval_id, from_status, to_status, action, comments, acted_by) VALUES (?, ?, 'approved', 'approve', ?, ?)",
      [id, existing[0].status, comments, req.session.user.id]
    );

    if (existing[0].inc_id) {
      await pool.execute("UPDATE inc_master SET status = 'approved', approved_by = ?, approved_at = NOW() WHERE id = ?", [req.session.user.id, existing[0].inc_id]);
    }

    res.json({ success: true, data: { message: "Request approved." } });
  } catch (err) {
    console.error("Approval approve error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to approve request." } });
  }
}));

router.post("/:id/reject", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [existing] = await pool.execute("SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Approval request not found." } });

    const comments = req.body.comments || "Rejected";
    await pool.execute("UPDATE approval_requests SET status = 'rejected', approver_id = ?, decided_at = NOW() WHERE id = ?", [req.session.user.id, id]);
    await pool.execute(
      "INSERT INTO approval_history (approval_id, from_status, to_status, action, comments, acted_by) VALUES (?, ?, 'rejected', 'reject', ?, ?)",
      [id, existing[0].status, comments, req.session.user.id]
    );

    if (existing[0].inc_id) {
      await pool.execute("UPDATE inc_master SET status = 'rejected' WHERE id = ?", [existing[0].inc_id]);
    }

    res.json({ success: true, data: { message: "Request rejected." } });
  } catch (err) {
    console.error("Approval reject error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to reject request." } });
  }
}));

router.post("/:id/modify", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [existing] = await pool.execute("SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Approval request not found." } });

    const comments = req.body.comments || null;
    const suggestedIncData = req.body.suggested_inc_data || null;

    await pool.execute(
      "UPDATE approval_requests SET status = 'modified', approver_id = ?, decided_at = NOW(), suggested_inc_data = ? WHERE id = ?",
      [req.session.user.id, suggestedIncData ? JSON.stringify(suggestedIncData) : null, id]
    );
    await pool.execute(
      "INSERT INTO approval_history (approval_id, from_status, to_status, action, comments, changes_made, acted_by) VALUES (?, ?, 'modified', 'modify', ?, ?, ?)",
      [id, existing[0].status, comments, suggestedIncData ? JSON.stringify(suggestedIncData) : null, req.session.user.id]
    );

    if (existing[0].inc_id && suggestedIncData) {
      await pool.execute("UPDATE inc_master SET status = 'rejected' WHERE id = ?", [existing[0].inc_id]);
    }

    res.json({ success: true, data: { message: "Modification requested." } });
  } catch (err) {
    console.error("Approval modify error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to request modification." } });
  }
}));

module.exports = router;
