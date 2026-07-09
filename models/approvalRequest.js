const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const ApprovalRequest = {
  async list(filters = {}, page = 1, perPage = 20) {
    const conditions = ['a.deleted_at IS NULL'];
    const params = [];

    if (filters.status) {
      conditions.push('a.status = ?');
      params.push(filters.status);
    }
    if (filters.inc_id) {
      conditions.push('a.inc_id = ?');
      params.push(filters.inc_id);
    }
    if (filters.requested_by) {
      conditions.push('a.requested_by = ?');
      params.push(filters.requested_by);
    }
    if (filters.approver_id) {
      conditions.push('a.approver_id = ?');
      params.push(filters.approver_id);
    }
    if (filters.type) {
      conditions.push('a.type = ?');
      params.push(filters.type);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * perPage;

    const countSql = `SELECT COUNT(*) AS total FROM approval_requests a ${where}`;
    const countResult = await db.fetchOne(countSql, params);
    const total = countResult ? countResult.total : 0;

    const sql = `
      SELECT a.*,
        u1.name AS requested_by_name, u1.employee_id AS requested_by_employee_id,
        u2.name AS approver_name, u2.employee_id AS approver_employee_id,
        i.inc_number, i.title AS inc_title
      FROM approval_requests a
      LEFT JOIN users u1 ON a.requested_by = u1.id
      LEFT JOIN users u2 ON a.approver_id = u2.id
      LEFT JOIN incs i ON a.inc_id = i.id
      ${where}
      ORDER BY a.created_at DESC
      LIMIT ? OFFSET ?
    `;
    const rows = await db.fetchAll(sql, [...params, perPage, offset]);

    return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
  },

  async find(id) {
    const sql = `
      SELECT a.*,
        u1.name AS requested_by_name, u1.employee_id AS requested_by_employee_id,
        u2.name AS approver_name, u2.employee_id AS approver_employee_id,
        i.inc_number, i.title AS inc_title
      FROM approval_requests a
      LEFT JOIN users u1 ON a.requested_by = u1.id
      LEFT JOIN users u2 ON a.approver_id = u2.id
      LEFT JOIN incs i ON a.inc_id = i.id
      WHERE a.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async create(data) {
    return db.insert('approval_requests', data);
  },

  async update(id, data) {
    return db.update('approval_requests', data, 'id = ?', [id]);
  },

  async getByIncId(incId) {
    const sql = `
      SELECT a.*,
        u1.name AS requested_by_name,
        u2.name AS approver_name
      FROM approval_requests a
      LEFT JOIN users u1 ON a.requested_by = u1.id
      LEFT JOIN users u2 ON a.approver_id = u2.id
      WHERE a.inc_id = ? AND a.deleted_at IS NULL
      ORDER BY a.created_at DESC
    `;
    return db.fetchAll(sql, [incId]);
  },

  async pendingCount() {
    const sql = `SELECT COUNT(*) AS count FROM approval_requests WHERE status = 'pending_approval' AND deleted_at IS NULL`;
    const row = await db.fetchOne(sql);
    return row ? row.count : 0;
  },
};

module.exports = ApprovalRequest;
