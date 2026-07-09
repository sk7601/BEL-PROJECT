const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const User = {
  async findByEmployeeId(employeeId) {
    const sql = `
      SELECT u.*, r.slug AS role_slug, r.name AS role_name, d.name AS department_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.employee_id = ?
    `;
    return db.fetchOne(sql, [employeeId]);
  },

  async find(id) {
    const sql = `
      SELECT u.*, r.slug AS role_slug, r.name AS role_name, d.name AS department_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async findByEmail(email) {
    const sql = `
      SELECT u.*, r.slug AS role_slug, r.name AS role_name, d.name AS department_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.email = ?
    `;
    return db.fetchOne(sql, [email]);
  },

  async list(filters = {}, page = 1, perPage = 20) {
    const conditions = ['u.deleted_at IS NULL'];
    const params = [];

    if (filters.search) {
      conditions.push('(u.name LIKE ? OR u.employee_id LIKE ? OR u.email LIKE ?)');
      const like = `%${filters.search}%`;
      params.push(like, like, like);
    }
    if (filters.role_id) {
      conditions.push('u.role_id = ?');
      params.push(filters.role_id);
    }
    if (filters.department_id) {
      conditions.push('u.department_id = ?');
      params.push(filters.department_id);
    }
    if (filters.status !== undefined) {
      conditions.push('u.status = ?');
      params.push(filters.status);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * perPage;

    const countSql = `SELECT COUNT(*) AS total FROM users u ${where}`;
    const countResult = await db.fetchOne(countSql, params);
    const total = countResult ? countResult.total : 0;

    const sql = `
      SELECT u.*, r.slug AS role_slug, r.name AS role_name, d.name AS department_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      ${where}
      ORDER BY u.created_at DESC
      LIMIT ? OFFSET ?
    `;
    const rows = await db.fetchAll(sql, [...params, perPage, offset]);

    return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
  },

  async create(data) {
    return db.insert('users', data);
  },

  async update(id, data) {
    return db.update('users', data, 'id = ?', [id]);
  },

  async delete(id) {
    return db.update('users', { deleted_at: new Date() }, 'id = ?', [id]);
  },

  async incrementFailedAttempts(id) {
    const sql = `UPDATE users SET failed_attempts = failed_attempts + 1 WHERE id = ?`;
    return db.query(sql, [id]);
  },

  async lockAccount(id, lockedUntil) {
    return db.update('users', { locked_until: lockedUntil }, 'id = ?', [id]);
  },

  async recordSuccessfulLogin(id) {
    const sql = `UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?`;
    return db.query(sql, [id]);
  },

  async updatePassword(id, hash) {
    return db.update('users', { password: hash }, 'id = ?', [id]);
  },

  async getPermissions(roleId) {
    const sql = `
      SELECT p.slug, p.name
      FROM permissions p
      JOIN role_permissions rp ON p.id = rp.permission_id
      WHERE rp.role_id = ?
    `;
    return db.fetchAll(sql, [roleId]);
  },

  isLocked(user) {
    if (!user || !user.locked_until) return false;
    return new Date(user.locked_until) > new Date();
  },

  async searchFulltext(query, limit = 20) {
    const sql = `
      SELECT u.id, u.employee_id, u.name, u.email, d.name AS department_name
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.deleted_at IS NULL
        AND (u.name LIKE ? OR u.employee_id LIKE ? OR u.email LIKE ?)
      ORDER BY u.name ASC
      LIMIT ?
    `;
    const like = `%${query}%`;
    return db.fetchAll(sql, [like, like, like, limit]);
  },
};

module.exports = User;
