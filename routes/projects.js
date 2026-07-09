const express = require("express");
const pool = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.use(requireAuth);

router.get("/stats", wrap(async (req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'planning' THEN 1 ELSE 0 END) AS planning,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status = 'on_hold' THEN 1 ELSE 0 END) AS on_hold,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
        COALESCE(SUM(budget), 0) AS total_budget,
        COALESCE(SUM(budget_spent), 0) AS total_spent,
        COALESCE(AVG(progress), 0) AS avg_progress
      FROM projects WHERE deleted_at IS NULL
    `);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error("Project stats error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load project statistics." } });
  }
}));

router.get("/", wrap(async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.per_page, 10) || 12));
    const offset = (page - 1) * perPage;
    const search = (req.query.search || "").trim();
    const status = (req.query.status || "").trim();
    const priority = (req.query.priority || "").trim();
    const departmentId = req.query.department_id ? parseInt(req.query.department_id, 10) : null;
    const sort = ["project_code", "name", "status", "priority", "progress", "start_date", "end_date", "created_at"].includes(req.query.sort) ? req.query.sort : "created_at";
    const dir = req.query.dir === "asc" ? "ASC" : "DESC";

    const conditions = ["p.deleted_at IS NULL"];
    const params = [];

    if (search) {
      conditions.push("(p.project_code LIKE ? OR p.name LIKE ? OR p.description LIKE ?)");
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    if (status) { conditions.push("p.status = ?"); params.push(status); }
    if (priority) { conditions.push("p.priority = ?"); params.push(priority); }
    if (departmentId) { conditions.push("p.department_id = ?"); params.push(departmentId); }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM projects p ${where}`, params);
    const total = countRows[0].total;

    const [rows] = await pool.execute(
      `SELECT p.*,
        d.name AS department_name, d.code AS department_code,
        u.first_name AS manager_first_name, u.last_name AS manager_last_name, u.employee_id AS manager_employee_id
       FROM projects p
       LEFT JOIN departments d ON p.department_id = d.id
       LEFT JOIN users u ON p.manager_id = u.id
       ${where}
       ORDER BY p.${sort} ${dir}
       LIMIT ? OFFSET ?`,
      [...params, perPage, offset]
    );

    const data = rows.map((r) => ({
      ...r,
      department: r.department_name ? { id: r.department_id, name: r.department_name, code: r.department_code } : null,
      manager: r.manager_first_name ? { id: r.manager_id, name: `${r.manager_first_name} ${r.manager_last_name}`, employee_id: r.manager_employee_id } : null,
    }));

    res.json({
      success: true,
      data,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    });
  } catch (err) {
    console.error("Projects list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load projects." } });
  }
}));

router.post("/", wrap(async (req, res) => {
  try {
    const {
      project_code, name, description, department_id, status, priority,
      progress, budget, start_date, end_date, manager_id,
    } = req.body;

    if (!project_code || !name) {
      return res.status(400).json({ success: false, error: { message: "Project code and name are required." } });
    }

    const [dup] = await pool.execute("SELECT id FROM projects WHERE project_code = ? AND deleted_at IS NULL", [project_code]);
    if (dup.length > 0) {
      return res.status(400).json({ success: false, error: { message: "Project code already exists." } });
    }

    const [result] = await pool.execute(
      `INSERT INTO projects (project_code, name, description, department_id, status, priority, progress, budget, start_date, end_date, manager_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [project_code, name, description || null, department_id || null, status || "planning", priority || "medium", progress || 0, budget || null, start_date || null, end_date || null, manager_id || null, req.session.user.id]
    );

    const projectId = result.insertId;

    await pool.execute(
      "INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'manager') ON DUPLICATE KEY UPDATE role = 'manager'",
      [projectId, manager_id || req.session.user.id]
    );

    await pool.execute("INSERT INTO project_activity (project_id, user_id, action, entity_type, entity_id) VALUES (?, ?, 'created', 'project', ?)", [projectId, req.session.user.id, projectId]);
    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'CREATE', 'project', 'project', ?, ?, ?)", [req.session.user.id, projectId, `Created project ${project_code}`, req.ip]);

    const [created] = await pool.execute("SELECT * FROM projects WHERE id = ?", [projectId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("Project create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create project." } });
  }
}));

router.get("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid project ID." } });

    const [rows] = await pool.execute(
      `SELECT p.*,
        d.name AS dept_name, d.code AS dept_code,
        u.first_name AS mgr_first, u.last_name AS mgr_last, u.employee_id AS mgr_emp,
        cb.first_name AS cb_first, cb.last_name AS cb_last
       FROM projects p
       LEFT JOIN departments d ON p.department_id = d.id
       LEFT JOIN users u ON p.manager_id = u.id
       LEFT JOIN users cb ON p.created_by = cb.id
       WHERE p.id = ? AND p.deleted_at IS NULL`,
      [id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { message: "Project not found." } });

    const p = rows[0];
    const [[memberCount]] = await pool.execute("SELECT COUNT(*) AS c FROM project_members WHERE project_id = ? AND left_at IS NULL", [id]);
    const [[taskCount]] = await pool.execute("SELECT COUNT(*) AS c FROM project_tasks WHERE project_id = ? AND deleted_at IS NULL", [id]);
    const [[msCount]] = await pool.execute("SELECT COUNT(*) AS c FROM milestones WHERE project_id = ?", [id]);

    res.json({
      success: true,
      data: {
        ...p,
        department: p.dept_name ? { id: p.department_id, name: p.dept_name, code: p.dept_code } : null,
        manager: p.mgr_first ? { id: p.manager_id, name: `${p.mgr_first} ${p.mgr_last}`, employee_id: p.mgr_emp } : null,
        created_by_name: p.cb_first ? `${p.cb_first} ${p.cb_last}` : null,
        counts: { members: memberCount.c, tasks: taskCount.c, milestones: msCount.c },
      },
    });
  } catch (err) {
    console.error("Project detail error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load project." } });
  }
}));

router.put("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid project ID." } });

    const [existing] = await pool.execute("SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Project not found." } });

    const {
      project_code, name, description, department_id, status, priority,
      progress, budget, budget_spent, start_date, end_date, actual_end_date, manager_id,
    } = req.body;

    if (project_code) {
      const [dup] = await pool.execute("SELECT id FROM projects WHERE project_code = ? AND id != ? AND deleted_at IS NULL", [project_code, id]);
      if (dup.length > 0) return res.status(400).json({ success: false, error: { message: "Project code already in use." } });
    }

    await pool.execute(
      `UPDATE projects SET
        project_code = COALESCE(?, project_code),
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        department_id = ?,
        status = COALESCE(?, status),
        priority = COALESCE(?, priority),
        progress = COALESCE(?, progress),
        budget = ?,
        budget_spent = COALESCE(?, budget_spent),
        start_date = ?,
        end_date = ?,
        actual_end_date = ?,
        manager_id = ?
       WHERE id = ?`,
      [project_code || null, name || null, description !== undefined ? description : null, department_id !== undefined ? department_id : null, status || null, priority || null, progress !== undefined ? progress : null, budget !== undefined ? budget : null, budget_spent !== undefined ? budget_spent : null, start_date !== undefined ? start_date : null, end_date !== undefined ? end_date : null, actual_end_date !== undefined ? actual_end_date : null, manager_id !== undefined ? manager_id : null, id]
    );

    await pool.execute("INSERT INTO project_activity (project_id, user_id, action, entity_type, entity_id) VALUES (?, ?, 'updated', 'project', ?)", [id, req.session.user.id, id]);
    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'UPDATE', 'project', 'project', ?, ?, ?)", [req.session.user.id, id, `Updated project ${id}`, req.ip]);

    const [updated] = await pool.execute("SELECT * FROM projects WHERE id = ?", [id]);
    res.json({ success: true, data: updated[0] });
  } catch (err) {
    console.error("Project update error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to update project." } });
  }
}));

router.delete("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid project ID." } });

    const [existing] = await pool.execute("SELECT id, project_code FROM projects WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Project not found." } });

    await pool.execute("UPDATE projects SET deleted_at = NOW() WHERE id = ?", [id]);
    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'DELETE', 'project', 'project', ?, ?, ?)", [req.session.user.id, id, `Deleted project ${existing[0].project_code}`, req.ip]);

    res.json({ success: true, data: { message: "Project deleted." } });
  } catch (err) {
    console.error("Project delete error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to delete project." } });
  }
}));

router.get("/:id/members", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT pm.*, u.employee_id, u.first_name, u.last_name, u.role AS user_role_slug, r.name AS user_role
       FROM project_members pm
       JOIN users u ON pm.user_id = u.id
       LEFT JOIN roles r ON u.role_id = r.id
       WHERE pm.project_id = ? AND pm.left_at IS NULL
       ORDER BY pm.joined_at`,
      [id]
    );
    const data = rows.map((r) => ({
      id: r.id, user_id: r.user_id, employee_id: r.employee_id,
      name: `${r.first_name} ${r.last_name}`, role: r.role, user_role: r.user_role || r.user_role_slug,
      joined_at: r.joined_at,
    }));
    res.json({ success: true, data });
  } catch (err) {
    console.error("Members list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load members." } });
  }
}));

router.post("/:id/members", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { user_id, role } = req.body;
    if (!user_id) return res.status(400).json({ success: false, error: { message: "User ID is required." } });

    const [uCheck] = await pool.execute("SELECT id FROM users WHERE id = ? AND deleted_at IS NULL", [user_id]);
    if (!uCheck[0]) return res.status(404).json({ success: false, error: { message: "User not found." } });

    await pool.execute(
      "INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role = VALUES(role), left_at = NULL",
      [id, user_id, role || "member"]
    );

    await pool.execute("INSERT INTO project_activity (project_id, user_id, action, entity_type, entity_id) VALUES (?, ?, 'member_added', 'member', ?)", [id, req.session.user.id, user_id]);

    res.status(201).json({ success: true, data: { message: "Member added." } });
  } catch (err) {
    console.error("Member add error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to add member." } });
  }
}));

router.delete("/:id/members/:userId", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const userId = parseInt(req.params.userId, 10);

    await pool.execute("UPDATE project_members SET left_at = NOW() WHERE project_id = ? AND user_id = ?", [id, userId]);
    await pool.execute("INSERT INTO project_activity (project_id, user_id, action, entity_type, entity_id) VALUES (?, ?, 'member_removed', 'member', ?)", [id, req.session.user.id, userId]);

    res.json({ success: true, data: { message: "Member removed." } });
  } catch (err) {
    console.error("Member remove error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to remove member." } });
  }
}));

router.get("/:id/tasks", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT t.*, CONCAT(u.first_name, ' ', u.last_name) AS assignee
       FROM project_tasks t
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE t.project_id = ? AND t.deleted_at IS NULL
       ORDER BY t.sort_order, t.created_at`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Tasks list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load tasks." } });
  }
}));

router.post("/:id/tasks", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, description, status, priority, assigned_to, start_date, due_date, estimated_hours } = req.body;
    if (!title) return res.status(400).json({ success: false, error: { message: "Task title is required." } });

    const [maxOrder] = await pool.execute("SELECT MAX(sort_order) AS m FROM project_tasks WHERE project_id = ?", [id]);
    const nextOrder = (maxOrder[0].m || 0) + 1;

    const [result] = await pool.execute(
      `INSERT INTO project_tasks (project_id, title, description, status, priority, assigned_to, start_date, due_date, estimated_hours, sort_order, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, title, description || null, status || "todo", priority || "medium", assigned_to || null, start_date || null, due_date || null, estimated_hours || null, nextOrder, req.session.user.id]
    );

    await pool.execute("INSERT INTO project_activity (project_id, user_id, action, entity_type, entity_id) VALUES (?, ?, 'task_created', 'task', ?)", [id, req.session.user.id, result.insertId]);

    const [created] = await pool.execute("SELECT * FROM project_tasks WHERE id = ?", [result.insertId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("Task create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create task." } });
  }
}));

router.put("/:id/tasks/:taskId", wrap(async (req, res) => {
  try {
    const taskId = parseInt(req.params.taskId, 10);
    const { title, description, status, priority, assigned_to, start_date, due_date, progress, estimated_hours, actual_hours } = req.body;

    const [existing] = await pool.execute("SELECT id FROM project_tasks WHERE id = ? AND deleted_at IS NULL", [taskId]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Task not found." } });

    await pool.execute(
      `UPDATE project_tasks SET
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        status = COALESCE(?, status),
        priority = COALESCE(?, priority),
        assigned_to = ?,
        start_date = ?,
        due_date = ?,
        progress = COALESCE(?, progress),
        estimated_hours = ?,
        actual_hours = ?,
        completed_at = CASE WHEN ? = 'done' AND completed_at IS NULL THEN NOW() ELSE completed_at END
       WHERE id = ?`,
      [title || null, description !== undefined ? description : null, status || null, priority || null, assigned_to !== undefined ? assigned_to : null, start_date !== undefined ? start_date : null, due_date !== undefined ? due_date : null, progress !== undefined ? progress : null, estimated_hours !== undefined ? estimated_hours : null, actual_hours !== undefined ? actual_hours : null, status || "todo", taskId]
    );

    await pool.execute("INSERT INTO project_activity (project_id, user_id, action, entity_type, entity_id) VALUES (?, ?, 'task_updated', 'task', ?)", [req.params.id, req.session.user.id, taskId]);

    const [updated] = await pool.execute("SELECT * FROM project_tasks WHERE id = ?", [taskId]);
    res.json({ success: true, data: updated[0] });
  } catch (err) {
    console.error("Task update error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to update task." } });
  }
}));

router.delete("/:id/tasks/:taskId", wrap(async (req, res) => {
  try {
    const taskId = parseInt(req.params.taskId, 10);
    await pool.execute("UPDATE project_tasks SET deleted_at = NOW() WHERE id = ?", [taskId]);
    res.json({ success: true, data: { message: "Task deleted." } });
  } catch (err) {
    console.error("Task delete error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to delete task." } });
  }
}));

router.get("/:id/milestones", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      "SELECT * FROM milestones WHERE project_id = ? ORDER BY due_date ASC",
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Milestones list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load milestones." } });
  }
}));

router.post("/:id/milestones", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, description, due_date } = req.body;
    if (!title || !due_date) return res.status(400).json({ success: false, error: { message: "Title and due date are required." } });

    const [result] = await pool.execute(
      "INSERT INTO milestones (project_id, title, description, due_date, created_by) VALUES (?, ?, ?, ?, ?)",
      [id, title, description || null, due_date, req.session.user.id]
    );

    const [created] = await pool.execute("SELECT * FROM milestones WHERE id = ?", [result.insertId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("Milestone create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create milestone." } });
  }
}));

router.put("/:id/milestones/:milestoneId", wrap(async (req, res) => {
  try {
    const milestoneId = parseInt(req.params.milestoneId, 10);
    const { title, description, due_date, status } = req.body;

    const achievedAt = status === "achieved" ? new Date() : null;
    await pool.execute(
      "UPDATE milestones SET title = COALESCE(?, title), description = COALESCE(?, description), due_date = COALESCE(?, due_date), status = COALESCE(?, status), achieved_at = COALESCE(?, achieved_at) WHERE id = ?",
      [title || null, description !== undefined ? description : null, due_date || null, status || null, achievedAt, milestoneId]
    );

    const [updated] = await pool.execute("SELECT * FROM milestones WHERE id = ?", [milestoneId]);
    res.json({ success: true, data: updated[0] });
  } catch (err) {
    console.error("Milestone update error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to update milestone." } });
  }
}));

router.get("/:id/risks", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT pr.*, CONCAT(u.first_name, ' ', u.last_name) AS owner_name
       FROM project_risks pr
       LEFT JOIN users u ON pr.owner_id = u.id
       WHERE pr.project_id = ?
       ORDER BY pr.created_at DESC`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Risks list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load risks." } });
  }
}));

router.post("/:id/risks", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, description, probability, impact, mitigation_plan } = req.body;
    if (!title) return res.status(400).json({ success: false, error: { message: "Risk title is required." } });

    const [result] = await pool.execute(
      `INSERT INTO project_risks (project_id, title, description, probability, impact, mitigation_plan, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, title, description || null, probability || "medium", impact || "medium", mitigation_plan || null, req.session.user.id]
    );

    const [created] = await pool.execute("SELECT * FROM project_risks WHERE id = ?", [result.insertId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("Risk create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create risk." } });
  }
}));

router.get("/:id/comments", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT pc.*, CONCAT(u.first_name, ' ', u.last_name) AS user_name, r.name AS user_role
       FROM project_comments pc
       JOIN users u ON pc.user_id = u.id
       LEFT JOIN roles r ON u.role_id = r.id
       WHERE pc.project_id = ? AND pc.deleted_at IS NULL
       ORDER BY pc.created_at DESC`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Comments list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load comments." } });
  }
}));

router.post("/:id/comments", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { comment } = req.body;
    if (!comment || !comment.trim()) return res.status(400).json({ success: false, error: { message: "Comment text is required." } });

    const [result] = await pool.execute(
      "INSERT INTO project_comments (project_id, user_id, comment) VALUES (?, ?, ?)",
      [id, req.session.user.id, comment.trim()]
    );

    const [created] = await pool.execute(
      `SELECT pc.*, CONCAT(u.first_name, ' ', u.last_name) AS user_name
       FROM project_comments pc JOIN users u ON pc.user_id = u.id
       WHERE pc.id = ?`,
      [result.insertId]
    );
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("Comment create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to add comment." } });
  }
}));

router.get("/:id/activity", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT pa.*, CONCAT(u.first_name, ' ', u.last_name) AS user_name
       FROM project_activity pa
       LEFT JOIN users u ON pa.user_id = u.id
       WHERE pa.project_id = ?
       ORDER BY pa.created_at DESC LIMIT 100`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Activity error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load activity." } });
  }
}));

router.get("/:id/timeline", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT pt.*, CONCAT(u.first_name, ' ', u.last_name) AS user_name
       FROM project_timeline pt
       LEFT JOIN users u ON pt.created_by = u.id
       WHERE pt.project_id = ?
       ORDER BY pt.event_date DESC LIMIT 100`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Timeline error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load timeline." } });
  }
}));

router.get("/:id/gantt", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);

    const [tasks] = await pool.execute(
      `SELECT id, title, status, progress, start_date, due_date AS end, priority
       FROM project_tasks WHERE project_id = ? AND deleted_at IS NULL
       ORDER BY sort_order, created_at`,
      [id]
    );

    const [milestones] = await pool.execute(
      "SELECT id, title, due_date AS date, status FROM milestones WHERE project_id = ? ORDER BY due_date",
      [id]
    );

    res.json({ success: true, data: { tasks, milestones } });
  } catch (err) {
    console.error("Gantt error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load Gantt data." } });
  }
}));

module.exports = router;
