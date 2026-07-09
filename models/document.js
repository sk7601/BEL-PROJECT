const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Document = {
  async getByIncId(incId) {
    const sql = `
      SELECT d.*, u.name AS uploaded_by_name
      FROM documents d
      LEFT JOIN users u ON d.uploaded_by = u.id
      WHERE d.inc_id = ? AND d.deleted_at IS NULL
      ORDER BY d.created_at DESC
    `;
    return db.fetchAll(sql, [incId]);
  },

  async getByProjectId(projectId) {
    const sql = `
      SELECT d.*, u.name AS uploaded_by_name
      FROM documents d
      LEFT JOIN users u ON d.uploaded_by = u.id
      WHERE d.project_id = ? AND d.deleted_at IS NULL
      ORDER BY d.created_at DESC
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async list(filters = {}, page = 1, perPage = 20) {
    const conditions = ['d.deleted_at IS NULL'];
    const params = [];

    if (filters.search) {
      conditions.push('(d.title LIKE ? OR d.filename LIKE ?)');
      const like = `%${filters.search}%`;
      params.push(like, like);
    }
    if (filters.inc_id) {
      conditions.push('d.inc_id = ?');
      params.push(filters.inc_id);
    }
    if (filters.project_id) {
      conditions.push('d.project_id = ?');
      params.push(filters.project_id);
    }
    if (filters.type) {
      conditions.push('d.type = ?');
      params.push(filters.type);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * perPage;

    const countSql = `SELECT COUNT(*) AS total FROM documents d ${where}`;
    const countResult = await db.fetchOne(countSql, params);
    const total = countResult ? countResult.total : 0;

    const sql = `
      SELECT d.*, u.name AS uploaded_by_name
      FROM documents d
      LEFT JOIN users u ON d.uploaded_by = u.id
      ${where}
      ORDER BY d.created_at DESC
      LIMIT ? OFFSET ?
    `;
    const rows = await db.fetchAll(sql, [...params, perPage, offset]);

    return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
  },

  async create(data) {
    return db.insert('documents', data);
  },

  async find(id) {
    const sql = `
      SELECT d.*, u.name AS uploaded_by_name
      FROM documents d
      LEFT JOIN users u ON d.uploaded_by = u.id
      WHERE d.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async delete(id) {
    return db.update('documents', { deleted_at: new Date() }, 'id = ?', [id]);
  },
};

module.exports = Document;
