const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 30;
const RATE_LIMIT_WINDOW_MINUTES = 15;
const RATE_LIMIT_MAX_ATTEMPTS = 20;

async function login(employeeId, password, portal) {
  try {
    const ip = arguments[3] || '0.0.0.0';
    const userAgent = arguments[4] || '';

    const recentAttempts = await getRecentLoginAttempts(employeeId, ip, RATE_LIMIT_WINDOW_MINUTES);
    if (recentAttempts >= RATE_LIMIT_MAX_ATTEMPTS) {
      await recordLoginHistory(null, employeeId, ip, userAgent, 'locked', 'Rate limit exceeded');
      return { success: false, error: { code: 'RATE_LIMIT', message: 'Too many login attempts. Please try again later.' } };
    }

    const [users] = await pool.query(
      `SELECT u.*, r.name as role_name, r.slug as role_slug, d.name as department_name
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.employee_id = ? AND u.is_active = 1 AND u.deleted_at IS NULL`,
      [employeeId]
    );

    if (users.length === 0) {
      await recordLoginHistory(null, employeeId, ip, userAgent, 'failed', 'User not found');
      return { success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials.' } };
    }

    const user = users[0];

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      await recordLoginHistory(user.id, employeeId, ip, userAgent, 'locked', 'Account locked');
      const remaining = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return { success: false, error: { code: 'ACCOUNT_LOCKED', message: `Account is locked. Try again in ${remaining} minutes.` } };
    }

    const validPassword = bcrypt.compareSync(password, user.password_hash);
    if (!validPassword) {
      const newAttempts = user.failed_login_attempts + 1;
      if (newAttempts >= MAX_FAILED_ATTEMPTS) {
        const lockUntil = new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000);
        await pool.query(
          'UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?',
          [newAttempts, lockUntil, user.id]
        );
        await recordLoginHistory(user.id, employeeId, ip, userAgent, 'locked', 'Account locked due to too many failures');
        return { success: false, error: { code: 'ACCOUNT_LOCKED', message: `Account locked due to ${MAX_FAILED_ATTEMPTS} failed attempts. Try again in ${LOCK_DURATION_MINUTES} minutes.` } };
      }
      await pool.query(
        'UPDATE users SET failed_login_attempts = ? WHERE id = ?',
        [newAttempts, user.id]
      );
      await recordLoginHistory(user.id, employeeId, ip, userAgent, 'failed', 'Invalid password');
      return { success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials.' } };
    }

    if (portal) {
      const expectedRole = portal.toLowerCase() === 'admin' ? 'admin' : null;
      if (expectedRole && user.role_slug !== expectedRole) {
        const msg = portal === 'Admin'
          ? 'Invalid Admin ID or Security Key.'
          : 'Access Denied: Incorrect Employee ID or Password.';
        await recordLoginHistory(user.id, employeeId, ip, userAgent, 'denied', `Role mismatch: expected ${expectedRole}, got ${user.role_slug}`);
        return { success: false, error: { code: 'ACCESS_DENIED', message: msg } };
      }
    }

    await pool.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?',
      [user.id]
    );

    await recordLoginHistory(user.id, employeeId, ip, userAgent, 'success', 'Login successful');

    await addAuditLog(user.id, 'LOGIN_SUCCESS', 'auth', null, null, null, null, ip, userAgent, `${user.role_slug} login`);

    const sessionData = {
      id: user.id,
      employeeId: user.employee_id,
      name: `${user.first_name} ${user.last_name}`,
      email: user.email,
      role: user.role_slug,
      roleName: user.role_name,
      roleId: user.role_id,
      departmentId: user.department_id,
      departmentName: user.department_name,
      avatar: user.avatar,
    };

    return {
      success: true,
      data: {
        user: sessionData,
        csrf_token: null,
        redirect: portal === 'Admin' ? '/dashboard.html' : '/dashboard.html',
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function logout(req) {
  try {
    if (req.session && req.session.user) {
      await addAuditLog(
        req.session.user.id, 'LOGOUT', 'auth', null, null,
        null, null, req.ip, req.headers['user-agent'] || '',
        'User logged out'
      );
    }
    return new Promise((resolve) => {
      req.session.destroy((err) => {
        if (err) {
          resolve({ success: false, error: { code: 'LOGOUT_ERROR', message: 'Failed to logout.' } });
        } else {
          resolve({ success: true, data: { message: 'Logged out successfully.' } });
        }
      });
    });
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function currentUser(req) {
  try {
    if (!req.session || !req.session.user) {
      return { success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No authenticated user.' } };
    }
    const [users] = await pool.query(
      `SELECT u.id, u.employee_id, u.email, u.first_name, u.last_name, u.phone,
              u.avatar, u.department_id, u.role_id, u.is_active,
              r.name as role_name, r.slug as role_slug, d.name as department_name
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ? AND u.deleted_at IS NULL`,
      [req.session.user.id]
    );
    if (users.length === 0) {
      return { success: false, error: { code: 'USER_NOT_FOUND', message: 'User not found.' } };
    }
    return { success: true, data: { user: users[0] } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

function isAuthenticated(req) {
  return !!(req.session && req.session.user);
}

async function forgotPassword(email) {
  try {
    if (!email) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Email is required.' } };
    }
    const [users] = await pool.query(
      'SELECT id, email FROM users WHERE email = ? AND is_active = 1 AND deleted_at IS NULL',
      [email]
    );
    if (users.length === 0) {
      return { success: true, data: { message: 'If the email exists, a reset link has been sent.' } };
    }
    const user = users[0];
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await pool.query(
      'INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)',
      [user.id, token, expiresAt]
    );
    await addAuditLog(user.id, 'PASSWORD_RESET_REQUESTED', 'auth', null, null, null, null, null, null, 'Password reset requested');
    return { success: true, data: { message: 'If the email exists, a reset link has been sent.', token } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function resetPassword(token, password, confirmPassword) {
  try {
    if (!token || !password || !confirmPassword) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Token, password, and confirm password are required.' } };
    }
    if (password !== confirmPassword) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Passwords do not match.' } };
    }
    if (password.length < 8) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Password must be at least 8 characters.' } };
    }
    const [resets] = await pool.query(
      'SELECT * FROM password_resets WHERE token = ? AND used_at IS NULL AND expires_at > NOW()',
      [token]
    );
    if (resets.length === 0) {
      return { success: false, error: { code: 'INVALID_TOKEN', message: 'Invalid or expired reset token.' } };
    }
    const resetRecord = resets[0];
    const hash = bcrypt.hashSync(password, 12);
    await pool.query('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [hash, resetRecord.user_id]);
    await pool.query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [resetRecord.id]);
    await addAuditLog(resetRecord.user_id, 'PASSWORD_RESET_COMPLETED', 'auth', null, null, null, null, null, null, 'Password reset completed');
    return { success: true, data: { message: 'Password has been reset successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function changePassword(req, currentPassword, newPassword, confirmPassword) {
  try {
    if (!req.session || !req.session.user) {
      return { success: false, error: { code: 'NOT_AUTHENTICATED', message: 'Authentication required.' } };
    }
    if (!currentPassword || !newPassword || !confirmPassword) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'All password fields are required.' } };
    }
    if (newPassword !== confirmPassword) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'New passwords do not match.' } };
    }
    if (newPassword.length < 8) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'New password must be at least 8 characters.' } };
    }
    const [users] = await pool.query(
      'SELECT id, password_hash FROM users WHERE id = ? AND is_active = 1 AND deleted_at IS NULL',
      [req.session.user.id]
    );
    if (users.length === 0) {
      return { success: false, error: { code: 'USER_NOT_FOUND', message: 'User not found.' } };
    }
    const user = users[0];
    if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
      return { success: false, error: { code: 'INVALID_PASSWORD', message: 'Current password is incorrect.' } };
    }
    const hash = bcrypt.hashSync(newPassword, 12);
    await pool.query('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [hash, user.id]);
    await addAuditLog(user.id, 'PASSWORD_CHANGED', 'auth', null, null, null, null, req.ip, req.headers['user-agent'] || '', 'Password changed');
    return { success: true, data: { message: 'Password changed successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getRecentLoginAttempts(employeeId, ip, windowMinutes) {
  const threshold = new Date(Date.now() - windowMinutes * 60 * 1000);
  const [rows] = await pool.query(
    `SELECT COUNT(*) as cnt FROM login_history
     WHERE employee_id = ? AND ip_address = ? AND created_at > ? AND status IN ('failed','locked')`,
    [employeeId, ip, threshold]
  );
  return rows[0].cnt;
}

async function recordLoginHistory(userId, employeeId, ip, userAgent, status, failureReason) {
  await pool.query(
    `INSERT INTO login_history (user_id, employee_id, ip_address, user_agent, status, failure_reason)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, employeeId, ip, userAgent || null, status, failureReason || null]
  );
}

async function addAuditLog(userId, action, module, entityType, entityId, oldValues, newValues, ip, userAgent, details) {
  await pool.query(
    `INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, old_values, new_values, ip_address, user_agent, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, action, module, entityType || null, entityId || null,
     oldValues ? JSON.stringify(oldValues) : null,
     newValues ? JSON.stringify(newValues) : null,
     ip || null, userAgent || null, details || null]
  );
}

module.exports = { login, logout, currentUser, isAuthenticated, forgotPassword, resetPassword, changePassword, addAuditLog };
