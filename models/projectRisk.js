const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const ProjectRisk = {
  async find(id) {
    const sql = `
      SELECT r.*, u.name AS created_by_name, u2.name AS assigned_to_name
      FROM project_risks r
      LEFT JOIN users u ON r.created_by = u.id
      LEFT JOIN users u2 ON r.assigned_to = u2.id
      WHERE r.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async listByProject(projectId) {
    const sql = `
      SELECT r.*, u.name AS created_by_name, u2.name AS assigned_to_name
      FROM project_risks r
      LEFT JOIN users u ON r.created_by = u.id
      LEFT JOIN users u2 ON r.assigned_to = u2.id
      WHERE r.project_id = ?
      ORDER BY r.severity DESC, r.created_at DESC
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async create(data) {
    return db.insert('project_risks', data);
  },

  async update(id, data) {
    return db.update('project_risks', data, 'id = ?', [id]);
  },
};

module.exports = ProjectRisk;
