const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const AuditLog = {
  async log(userId, action, module, entityType, entityId, oldValues = null, newValues = null, details = null, ipAddress = null, userAgent = null) {
    return db.insert('audit_logs', {
      user_id: userId,
      action: action,
      module: module,
      entity_type: entityType,
      entity_id: entityId,
      old_values: oldValues ? JSON.stringify(oldValues) : null,
      new_values: newValues ? JSON.stringify(newValues) : null,
      details: details,
      ip_address: ipAddress,
      user_agent: userAgent,
    });
  },

  async list(filters = {}, page = 1, perPage = 20) {
    const conditions = [];
    const params = [];

    if (filters.user_id) {
      conditions.push('a.user_id = ?');
      params.push(filters.user_id);
    }
    if (filters.action) {
      conditions.push('a.action = ?');
      params.push(filters.action);
    }
    if (filters.module) {
      conditions.push('a.module = ?');
      params.push(filters.module);
    }
    if (filters.entity_type) {
      conditions.push('a.entity_type = ?');
      params.push(filters.entity_type);
    }
    if (filters.entity_id) {
      conditions.push('a.entity_id = ?');
      params.push(filters.entity_id);
    }
    if (filters.date_from) {
      conditions.push('a.created_at >= ?');
      params.push(filters.date_from);
    }
    if (filters.date_to) {
      conditions.push('a.created_at <= ?');
      params.push(filters.date_to);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * perPage;

    const countSql = `SELECT COUNT(*) AS total FROM audit_logs a ${where}`;
    const countResult = await db.fetchOne(countSql, params);
    const total = countResult ? countResult.total : 0;

    const sql = `
      SELECT a.*, u.name AS user_name, u.employee_id AS user_employee_id
      FROM audit_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ${where}
      ORDER BY a.created_at DESC
      LIMIT ? OFFSET ?
    `;
    const rows = await db.fetchAll(sql, [...params, perPage, offset]);

    return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
  },

  async getByEntity(entityType, entityId) {
    const sql = `
      SELECT a.*, u.name AS user_name, u.employee_id AS user_employee_id
      FROM audit_logs a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.entity_type = ? AND a.entity_id = ?
      ORDER BY a.created_at DESC
    `;
    return db.fetchAll(sql, [entityType, entityId]);
  },
};

module.exports = AuditLog;
