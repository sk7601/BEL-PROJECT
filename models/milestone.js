const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Milestone = {
  async find(id) {
    const sql = `
      SELECT m.*, u.name AS created_by_name
      FROM milestones m
      LEFT JOIN users u ON m.created_by = u.id
      WHERE m.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async listByProject(projectId) {
    const sql = `
      SELECT m.*, u.name AS created_by_name
      FROM milestones m
      LEFT JOIN users u ON m.created_by = u.id
      WHERE m.project_id = ?
      ORDER BY m.due_date ASC, m.sort_order ASC
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async create(data) {
    return db.insert('milestones', data);
  },

  async update(id, data) {
    return db.update('milestones', data, 'id = ?', [id]);
  },
};

module.exports = Milestone;
