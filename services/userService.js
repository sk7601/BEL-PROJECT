const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const { addAuditLog } = require('./authService');

async function list(query) {
  try {
    const page = parseInt(query.page) || 1;
    const perPage = parseInt(query.perPage) || 20;
    const offset = (page - 1) * perPage;
    const search = query.search || '';
    const roleId = query.roleId || '';
    const departmentId = query.departmentId || '';
    const isActive = query.isActive !== undefined ? query.isActive : '';
    const sortBy = query.sortBy || 'created_at';
    const sortDir = (query.sortDir || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const allowedSort = ['created_at', 'employee_id', 'first_name', 'last_name', 'email'];
    if (!allowedSort.includes(sortBy)) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid sort field.' } };
    }

    let where = 'WHERE u.deleted_at IS NULL';
    const params = [];

    if (search) {
      where += ' AND (u.employee_id LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }
    if (roleId) {
      where += ' AND u.role_id = ?';
      params.push(roleId);
    }
    if (departmentId) {
      where += ' AND u.department_id = ?';
      params.push(departmentId);
    }
    if (isActive !== '') {
      where += ' AND u.is_active = ?';
      params.push(parseInt(isActive));
    }

    const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM users u ${where}`, params);
    const total = countRows[0].total;

    const sql = `
      SELECT u.id, u.employee_id, u.email, u.first_name, u.last_name, u.phone, u.avatar,
             u.department_id, u.role_id, u.is_active, u.last_login_at, u.password_changed_at,
             u.must_change_password, u.failed_login_attempts, u.locked_until, u.created_at, u.updated_at,
             r.name as role_name, r.slug as role_slug, d.name as department_name, d.code as department_code
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      ${where}
      ORDER BY u.${sortBy} ${sortDir}
      LIMIT ? OFFSET ?`;
    params.push(perPage, offset);

    const [rows] = await pool.query(sql, params);
    return {
      success: true,
      data: {
        items: rows,
        pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) },
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function get(id) {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.employee_id, u.email, u.first_name, u.last_name, u.phone, u.avatar,
              u.department_id, u.role_id, u.is_active, u.last_login_at, u.password_changed_at,
              u.must_change_password, u.failed_login_attempts, u.locked_until, u.created_at, u.updated_at,
              u.created_by, r.name as role_name, r.slug as role_slug,
              d.name as department_name, d.code as department_code
       FROM users u
       LEFT JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ? AND u.deleted_at IS NULL`,
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'User not found.' } };
    }
    return { success: true, data: rows[0] };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function create(input, req) {
  try {
    const { employeeId, email, password, firstName, lastName, phone, departmentId, roleId } = input;

    if (!employeeId || !password || !firstName || !lastName) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'employeeId, password, firstName, and lastName are required.' } };
    }
    if (password.length < 8) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Password must be at least 8 characters.' } };
    }

    const [existing] = await pool.query(
      'SELECT id FROM users WHERE (employee_id = ? OR email = ?) AND deleted_at IS NULL',
      [employeeId, email || '']
    );
    if (existing.length > 0) {
      return { success: false, error: { code: 'DUPLICATE', message: 'Employee ID or email already exists.' } };
    }

    const hash = bcrypt.hashSync(password, 12);

    const [result] = await pool.query(
      `INSERT INTO users (employee_id, email, password_hash, first_name, last_name, phone, department_id, role_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [employeeId, email || null, hash, firstName, lastName, phone || null,
       departmentId || null, roleId || null, req.session.user.id]
    );

    await addAuditLog(req.session.user.id, 'USER_CREATED', 'users', 'user', result.insertId, null,
      { employeeId, firstName, lastName }, req.ip, req.headers['user-agent'] || '', 'User created');

    return { success: true, data: { id: result.insertId, message: 'User created successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function update(id, input, req) {
  try {
    const [existing] = await pool.query(
      'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'User not found.' } };
    }

    const allowedFields = ['email', 'firstName', 'lastName', 'phone', 'avatar', 'departmentId', 'roleId', 'isActive'];
    const updates = [];
    const params = [];

    for (const field of allowedFields) {
      if (input[field] !== undefined) {
        const snakeField = field.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);
        updates.push(`${snakeField} = ?`);
        params.push(input[field]);
      }
    }

    if (updates.length === 0) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'No fields to update.' } };
    }

    params.push(id);
    await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    await addAuditLog(req.session.user.id, 'USER_UPDATED', 'users', 'user', id, existing[0], input,
      req.ip, req.headers['user-agent'] || '', 'User updated');

    return { success: true, data: { message: 'User updated successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function deleteUser(id, req) {
  try {
    if (parseInt(id) === req.session.user.id) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Cannot delete your own account.' } };
    }

    const [existing] = await pool.query(
      'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'User not found.' } };
    }

    await pool.query('UPDATE users SET deleted_at = NOW(), is_active = 0 WHERE id = ?', [id]);

    await addAuditLog(req.session.user.id, 'USER_DELETED', 'users', 'user', id, existing[0], null,
      req.ip, req.headers['user-agent'] || '', 'User deleted');

    return { success: true, data: { message: 'User deactivated successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function resetPassword(id, req) {
  try {
    const [users] = await pool.query(
      'SELECT id, employee_id FROM users WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (users.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'User not found.' } };
    }

    const tempPassword = 'Bel@' + Math.random().toString(36).substring(2, 8).toUpperCase();
    const hash = bcrypt.hashSync(tempPassword, 12);

    await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = 1, failed_login_attempts = 0, locked_until = NULL WHERE id = ?',
      [hash, id]
    );

    await addAuditLog(req.session.user.id, 'USER_PASSWORD_RESET', 'users', 'user', id,
      null, { passwordReset: true }, req.ip, req.headers['user-agent'] || '',
      `Password reset for user ${users[0].employee_id}`);

    return { success: true, data: { message: 'Password reset successfully.', temporaryPassword: tempPassword } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getLoginHistory(userId) {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM login_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      [userId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

module.exports = { list, get, create, update, delete: deleteUser, resetPassword, getLoginHistory };
