const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Drawing = {
  async find(id) {
    const sql = `
      SELECT d.*, u.name AS uploaded_by_name
      FROM drawings d
      LEFT JOIN users u ON d.uploaded_by = u.id
      WHERE d.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async listDrawings(filters = {}) {
    const conditions = ['d.deleted_at IS NULL'];
    const params = [];

    if (filters.inc_id) {
      conditions.push('d.inc_id = ?');
      params.push(filters.inc_id);
    }
    if (filters.project_id) {
      conditions.push('d.project_id = ?');
      params.push(filters.project_id);
    }
    if (filters.drawing_number) {
      conditions.push('d.drawing_number LIKE ?');
      params.push(`%${filters.drawing_number}%`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT d.*, u.name AS uploaded_by_name
      FROM drawings d
      LEFT JOIN users u ON d.uploaded_by = u.id
      ${where}
      ORDER BY d.created_at DESC
    `;
    return db.fetchAll(sql, params);
  },
};

module.exports = Drawing;
