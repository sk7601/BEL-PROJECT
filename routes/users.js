const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const pool = require("../config/database");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.use(requireAuth);

router.get("/", wrap(async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.per_page, 10) || 25));
    const offset = (page - 1) * perPage;
    const search = (req.query.search || "").trim();
    const roleId = req.query.role_id ? parseInt(req.query.role_id, 10) : null;
    const departmentId = req.query.department_id ? parseInt(req.query.department_id, 10) : null;
    const isActive = req.query.is_active !== undefined && req.query.is_active !== "" ? parseInt(req.query.is_active, 10) : null;

    const conditions = ["u.deleted_at IS NULL"];
    const params = [];

    if (search) {
      conditions.push("(u.employee_id LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ? OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?)");
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }
    if (roleId) { conditions.push("u.role_id = ?"); params.push(roleId); }
    if (departmentId) { conditions.push("u.department_id = ?"); params.push(departmentId); }
    if (isActive !== null) { conditions.push("u.is_active = ?"); params.push(isActive); }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM users u ${where}`, params);
    const total = countRows[0].total;

    const [rows] = await pool.execute(
      `SELECT u.id, u.employee_id, u.email, u.first_name, u.last_name, u.phone, u.avatar,
              u.department_id, u.role_id, u.is_active, u.must_change_password, u.last_login_at, u.created_at,
              r.id AS role_id_val, r.name AS role_name, r.slug AS role_slug,
              d.name AS department_name, d.code AS department_code
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       ${where}
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, perPage, offset]
    );

    const data = rows.map((r) => ({
      id: r.id,
      employee_id: r.employee_id,
      email: r.email,
      first_name: r.first_name,
      last_name: r.last_name,
      name: `${r.first_name} ${r.last_name}`,
      phone: r.phone,
      avatar: r.avatar,
      is_active: !!r.is_active,
      must_change_password: !!r.must_change_password,
      last_login_at: r.last_login_at,
      created_at: r.created_at,
      role: r.role_id_val ? { id: r.role_id_val, name: r.role_name, slug: r.role_slug } : null,
      department: r.department_name ? { id: r.department_id, name: r.department_name, code: r.department_code } : null,
    }));

    res.json({
      success: true,
      data,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    });
  } catch (err) {
    console.error("Users list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load users." } });
  }
}));

router.post("/", requireAdmin, wrap(async (req, res) => {
  try {
    const { employee_id, email, first_name, last_name, phone, password, role_id, department_id, is_active, must_change_password } = req.body;

    if (!employee_id || !first_name || !last_name || !role_id) {
      return res.status(400).json({ success: false, error: { message: "Employee ID, name, and role are required.", details: { employee_id: !employee_id ? "Required" : null, first_name: !first_name ? "Required" : null, last_name: !last_name ? "Required" : null, role_id: !role_id ? "Required" : null } } });
    }

    const [dup] = await pool.execute("SELECT id FROM users WHERE employee_id = ? AND deleted_at IS NULL", [employee_id]);
    if (dup.length > 0) {
      return res.status(400).json({ success: false, error: { message: "Employee ID already exists." } });
    }

    if (email) {
      const [emailDup] = await pool.execute("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL", [email]);
      if (emailDup.length > 0) {
        return res.status(400).json({ success: false, error: { message: "Email already in use." } });
      }
    }

    const tempPassword = password || crypto.randomBytes(8).toString("hex");
    const hash = await bcrypt.hash(tempPassword, 12);

    const [result] = await pool.execute(
      `INSERT INTO users (employee_id, email, password_hash, first_name, last_name, phone, role_id, department_id, is_active, must_change_password, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [employee_id, email || null, hash, first_name, last_name, phone || null, role_id, department_id || null, is_active !== undefined ? is_active : 1, must_change_password || 0, req.session.user.id]
    );

    const userId = result.insertId;

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'CREATE', 'users', 'user', ?, ?, ?)", [req.session.user.id, userId, `Created user ${employee_id}`, req.ip]);

    const [created] = await pool.execute("SELECT id, employee_id, email, first_name, last_name, role_id, department_id, is_active FROM users WHERE id = ?", [userId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("User create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create user." } });
  }
}));

router.get("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid user ID." } });

    const [rows] = await pool.execute(
      `SELECT u.id, u.employee_id, u.email, u.first_name, u.last_name, u.phone, u.avatar,
              u.department_id, u.role_id, u.is_active, u.must_change_password, u.last_login_at, u.created_at, u.created_by,
              r.id AS role_id_val, r.name AS role_name, r.slug AS role_slug,
              d.name AS department_name, d.code AS department_code
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ? AND u.deleted_at IS NULL`,
      [id]
    );

    if (!rows[0]) return res.status(404).json({ success: false, error: { message: "User not found." } });

    const r = rows[0];
    res.json({
      success: true,
      data: {
        id: r.id,
        employee_id: r.employee_id,
        email: r.email,
        first_name: r.first_name,
        last_name: r.last_name,
        name: `${r.first_name} ${r.last_name}`,
        phone: r.phone,
        avatar: r.avatar,
        is_active: !!r.is_active,
        must_change_password: !!r.must_change_password,
        last_login_at: r.last_login_at,
        created_at: r.created_at,
        role: r.role_id_val ? { id: r.role_id_val, name: r.role_name, slug: r.role_slug } : null,
        department: r.department_name ? { id: r.department_id, name: r.department_name, code: r.department_code } : null,
      },
    });
  } catch (err) {
    console.error("User detail error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load user." } });
  }
}));

router.put("/:id", requireAdmin, wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid user ID." } });

    const [existing] = await pool.execute("SELECT id, employee_id FROM users WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "User not found." } });

    const { email, first_name, last_name, phone, password, role_id, department_id, is_active, must_change_password } = req.body;

    if (email) {
      const [emailDup] = await pool.execute("SELECT id FROM users WHERE email = ? AND id != ? AND deleted_at IS NULL", [email, id]);
      if (emailDup.length > 0) {
        return res.status(400).json({ success: false, error: { message: "Email already in use." } });
      }
    }

    const updates = {};
    if (email !== undefined) updates.email = email || null;
    if (first_name !== undefined) updates.first_name = first_name;
    if (last_name !== undefined) updates.last_name = last_name;
    if (phone !== undefined) updates.phone = phone || null;
    if (role_id !== undefined) updates.role_id = role_id;
    if (department_id !== undefined) updates.department_id = department_id || null;
    if (is_active !== undefined) updates.is_active = is_active ? 1 : 0;
    if (must_change_password !== undefined) updates.must_change_password = must_change_password ? 1 : 0;

    if (password) {
      updates.password_hash = await bcrypt.hash(password, 12);
    }

    if (Object.keys(updates).length > 0) {
      const setClauses = Object.keys(updates).map((k) => `\`${k}\` = ?`).join(", ");
      const values = Object.values(updates);
      await pool.execute(`UPDATE users SET ${setClauses} WHERE id = ?`, [...values, id]);
    }

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'UPDATE', 'users', 'user', ?, ?, ?)", [req.session.user.id, id, `Updated user ${existing[0].employee_id}`, req.ip]);

    const [updated] = await pool.execute(
      "SELECT u.*, r.name AS role_name, r.slug AS role_slug, d.name AS department_name FROM users u LEFT JOIN roles r ON u.role_id = r.id LEFT JOIN departments d ON u.department_id = d.id WHERE u.id = ?",
      [id]
    );
    res.json({ success: true, data: updated[0] });
  } catch (err) {
    console.error("User update error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to update user." } });
  }
}));

router.delete("/:id", requireAdmin, wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid user ID." } });

    const [existing] = await pool.execute("SELECT id, employee_id, role_id FROM users WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "User not found." } });

    if (existing[0].role_id === 1 && req.session.user.id === id) {
      return res.status(400).json({ success: false, error: { message: "Cannot delete your own admin account." } });
    }

    await pool.execute("UPDATE users SET deleted_at = NOW(), is_active = 0 WHERE id = ?", [id]);
    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'DELETE', 'users', 'user', ?, ?, ?)", [req.session.user.id, id, `Deleted user ${existing[0].employee_id}`, req.ip]);

    res.json({ success: true, data: { message: "User deleted." } });
  } catch (err) {
    console.error("User delete error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to delete user." } });
  }
}));

router.post("/:id/reset-password", requireAdmin, wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid user ID." } });

    const [existing] = await pool.execute("SELECT id, employee_id FROM users WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "User not found." } });

    const { password, generate, return_password } = req.body;
    let newPassword;

    if (generate) {
      newPassword = crypto.randomBytes(8).toString("hex");
    } else if (password) {
      newPassword = password;
    } else {
      newPassword = crypto.randomBytes(8).toString("hex");
    }

    const hash = await bcrypt.hash(newPassword, 12);
    await pool.execute("UPDATE users SET password_hash = ?, must_change_password = 1, password_changed_at = NOW() WHERE id = ?", [hash, id]);

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'UPDATE', 'users', 'user', ?, ?, ?)", [req.session.user.id, id, `Reset password for user ${existing[0].employee_id}`, req.ip]);

    const responseData = { message: "Password reset successfully." };
    if (return_password) {
      responseData.temporary_password = newPassword;
    }

    res.json({ success: true, data: responseData });
  } catch (err) {
    console.error("User reset password error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to reset password." } });
  }
}));

module.exports = router;
