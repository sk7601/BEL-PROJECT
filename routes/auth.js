const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const pool = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.post("/login", wrap(async (req, res) => {
  try {
    const { employee_id, password, portal } = req.body;

    if (!employee_id || !password) {
      return res.status(400).json({ success: false, error: { message: "Employee ID and password are required." } });
    }

    const [rows] = await pool.execute(
      `SELECT u.*, r.slug AS role_slug, r.name AS role_name, d.name AS department_name
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.employee_id = ? AND u.is_active = 1 AND u.deleted_at IS NULL`,
      [String(employee_id).trim()]
    );

    const user = rows[0];
    if (!user) {
      await logLoginAttempt(pool, null, employee_id, req.ip, req.get("user-agent"), "failed", "User not found");
      return res.status(401).json({ success: false, error: { message: "Invalid Employee ID or Password." } });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      await logLoginAttempt(pool, user.id, employee_id, req.ip, req.get("user-agent"), "locked", "Account locked");
      return res.status(423).json({ success: false, error: { message: "Account is locked. Please try again later." } });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await incrementFailedAttempts(pool, user.id);
      const [uRows] = await pool.execute("SELECT failed_login_attempts FROM users WHERE id = ?", [user.id]);
      const attempts = uRows[0]?.failed_login_attempts || 0;
      if (attempts >= 5) {
        const lockUntil = new Date(Date.now() + 30 * 60 * 1000);
        await pool.execute("UPDATE users SET locked_until = ? WHERE id = ?", [lockUntil, user.id]);
        await logLoginAttempt(pool, user.id, employee_id, req.ip, req.get("user-agent"), "locked", "Too many failed attempts");
        return res.status(423).json({ success: false, error: { message: "Account locked due to too many failed attempts." } });
      }
      await logLoginAttempt(pool, user.id, employee_id, req.ip, req.get("user-agent"), "failed", "Wrong password");
      return res.status(401).json({ success: false, error: { message: "Invalid Employee ID or Password." } });
    }

    if (portal) {
      const portalRole = portal.toLowerCase() === "admin" ? "admin" : "employee";
      const roleMap = { admin: "admin", approver: "approver", engineer: "engineer", employee: "employee", viewer: "viewer" };
      const allowedRoles = portalRole === "admin" ? ["admin"] : ["approver", "engineer", "employee", "viewer"];
      if (!allowedRoles.includes(user.role_slug)) {
        const msg = portalRole === "admin"
          ? "Invalid Admin ID or Security Key."
          : "Access Denied: Incorrect Employee ID or Password.";
        await logLoginAttempt(pool, user.id, employee_id, req.ip, req.get("user-agent"), "denied", "Portal role mismatch");
        return res.status(403).json({ success: false, error: { message: msg } });
      }
    }

    await pool.execute(
      "UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?",
      [user.id]
    );
    await logLoginAttempt(pool, user.id, employee_id, req.ip, req.get("user-agent"), "success", null);

    req.session.user = {
      id: user.id,
      userId: user.employee_id,
      employeeId: user.employee_id,
      name: `${user.first_name} ${user.last_name}`,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      role: user.role_slug,
      roleName: user.role_name,
      departmentId: user.department_id,
      departmentName: user.department_name,
      roleId: user.role_id,
      avatar: user.avatar,
    };

    res.json({
      success: true,
      data: {
        user: req.session.user,
        redirect: "/dashboard.html",
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ success: false, error: { message: "Internal server error." } });
  }
}));

router.post("/logout", requireAuth, wrap(async (req, res) => {
  try {
    const user = req.session.user;
    req.session.destroy(() => {
      res.json({ success: true, data: { message: "Logged out successfully." } });
    });
  } catch (err) {
    console.error("Logout error:", err);
    res.status(500).json({ success: false, error: { message: "Logout failed." } });
  }
}));

router.get("/me", wrap(async (req, res) => {
  try {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ success: false, error: { message: "Not authenticated." } });
    }

    const [rows] = await pool.execute(
      `SELECT u.id, u.employee_id, u.email, u.first_name, u.last_name, u.phone, u.avatar,
              u.department_id, u.role_id, u.is_active, u.last_login_at, u.must_change_password,
              r.slug AS role_slug, r.name AS role_name,
              d.name AS department_name, d.code AS department_code
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ? AND u.is_active = 1 AND u.deleted_at IS NULL`,
      [req.session.user.id]
    );

    if (!rows[0]) {
      req.session.destroy(() => {});
      return res.status(401).json({ success: false, error: { message: "User no longer active." } });
    }

    const u = rows[0];
    const user = {
      id: u.id,
      employeeId: u.employee_id,
      name: `${u.first_name} ${u.last_name}`,
      firstName: u.first_name,
      lastName: u.last_name,
      email: u.email,
      phone: u.phone,
      avatar: u.avatar,
      role: u.role_slug,
      roleName: u.role_name,
      departmentId: u.department_id,
      departmentName: u.department_name,
      departmentCode: u.department_code,
      lastLoginAt: u.last_login_at,
      mustChangePassword: !!u.must_change_password,
    };

    req.session.user = { ...req.session.user, ...user };

    res.json({
      success: true,
      user: {
        id: u.id,
        userId: u.employee_id,
        name: user.name,
        firstName: u.first_name,
        lastName: u.last_name,
        email: u.email,
        role: u.role_slug,
        roleName: u.role_name,
        departmentId: u.department_id,
        departmentName: u.department_name,
        departmentCode: u.department_code,
        avatar: u.avatar,
        lastLoginAt: u.last_login_at,
        mustChangePassword: !!u.must_change_password,
      },
    });
  } catch (err) {
    console.error("Auth/me error:", err);
    res.status(500).json({ success: false, error: { message: "Internal server error." } });
  }
}));

router.post("/forgot-password", wrap(async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, error: { message: "Email is required." } });
    }

    const [rows] = await pool.execute(
      "SELECT id, employee_id, email FROM users WHERE email = ? AND is_active = 1 AND deleted_at IS NULL",
      [email.trim()]
    );
    const user = rows[0];

    const baseMsg = "If an account with that email exists, a password reset link has been sent.";

    if (!user) {
      return res.json({ success: true, data: { message: baseMsg } });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await pool.execute(
      "INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)",
      [user.id, token, expiresAt]
    );

    const responseData = { message: baseMsg };
    if (process.env.APP_ENV === "local" || process.env.APP_DEBUG === "true") {
      responseData.dev_reset_url = `/reset-password?token=${token}`;
    }

    res.json({ success: true, data: responseData });
  } catch (err) {
    console.error("Forgot password error:", err);
    res.status(500).json({ success: false, error: { message: "Internal server error." } });
  }
}));

router.post("/reset-password", wrap(async (req, res) => {
  try {
    const { token, password, password_confirm } = req.body;
    if (!token || !password) {
      return res.status(400).json({ success: false, error: { message: "Token and new password are required." } });
    }
    if (password !== password_confirm) {
      return res.status(400).json({ success: false, error: { message: "Passwords do not match." } });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, error: { message: "Password must be at least 8 characters." } });
    }

    const [rows] = await pool.execute(
      "SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token = ?",
      [token]
    );
    const reset = rows[0];

    if (!reset) {
      return res.status(400).json({ success: false, error: { message: "Invalid or expired reset token." } });
    }
    if (reset.used_at) {
      return res.status(400).json({ success: false, error: { message: "Reset token has already been used." } });
    }
    if (new Date(reset.expires_at) < new Date()) {
      return res.status(400).json({ success: false, error: { message: "Reset token has expired." } });
    }

    const hash = await bcrypt.hash(password, 12);
    await pool.execute("UPDATE users SET password_hash = ?, password_changed_at = NOW(), must_change_password = 0 WHERE id = ?", [hash, reset.user_id]);
    await pool.execute("UPDATE password_resets SET used_at = NOW() WHERE id = ?", [reset.id]);

    res.json({ success: true, data: { message: "Password reset successful. You can now log in." } });
  } catch (err) {
    console.error("Reset password error:", err);
    res.status(500).json({ success: false, error: { message: "Internal server error." } });
  }
}));

router.post("/change-password", requireAuth, wrap(async (req, res) => {
  try {
    const { current_password, new_password, confirm_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ success: false, error: { message: "Current and new password are required." } });
    }
    if (new_password !== confirm_password) {
      return res.status(400).json({ success: false, error: { message: "New passwords do not match." } });
    }
    if (new_password.length < 8) {
      return res.status(400).json({ success: false, error: { message: "Password must be at least 8 characters." } });
    }

    const [rows] = await pool.execute("SELECT id, password_hash FROM users WHERE id = ?", [req.session.user.id]);
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ success: false, error: { message: "User not found." } });
    }

    const valid = await bcrypt.compare(current_password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ success: false, error: { message: "Current password is incorrect." } });
    }

    const hash = await bcrypt.hash(new_password, 12);
    await pool.execute("UPDATE users SET password_hash = ?, password_changed_at = NOW(), must_change_password = 0 WHERE id = ?", [hash, req.session.user.id]);

    res.json({ success: true, data: { message: "Password changed successfully." } });
  } catch (err) {
    console.error("Change password error:", err);
    res.status(500).json({ success: false, error: { message: "Internal server error." } });
  }
}));

router.get("/login-history", requireAuth, wrap(async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(50, Math.max(1, parseInt(req.query.per_page, 10) || 20));
    const offset = (page - 1) * perPage;

    const [countRows] = await pool.execute(
      "SELECT COUNT(*) AS total FROM login_history WHERE user_id = ?",
      [req.session.user.id]
    );
    const total = countRows[0].total;

    const [rows] = await pool.execute(
      `SELECT id, employee_id, ip_address, status, failure_reason, created_at
       FROM login_history WHERE user_id = ?
       ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [req.session.user.id, perPage, offset]
    );

    res.json({
      success: true,
      data: rows,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    });
  } catch (err) {
    console.error("Login history error:", err);
    res.status(500).json({ success: false, error: { message: "Internal server error." } });
  }
}));

async function logLoginAttempt(conn, userId, employeeId, ip, userAgent, status, failureReason) {
  try {
    await conn.execute(
      "INSERT INTO login_history (user_id, employee_id, ip_address, user_agent, status, failure_reason) VALUES (?, ?, ?, ?, ?, ?)",
      [userId, employeeId, ip || null, (userAgent || "").substring(0, 500), status, failureReason || null]
    );
  } catch (_) {}
}

async function incrementFailedAttempts(conn, userId) {
  try {
    await conn.execute("UPDATE users SET failed_login_attempts = failed_login_attempts + 1 WHERE id = ?", [userId]);
  } catch (_) {}
}

module.exports = router;
