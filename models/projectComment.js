const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const ProjectComment = {
  async listByProject(projectId) {
    const sql = `
      SELECT c.*, u.name AS user_name, u.employee_id AS user_employee_id
      FROM project_comments c
      LEFT JOIN users u ON c.user_id = u.id
      WHERE c.project_id = ?
      ORDER BY c.created_at ASC
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async create(data) {
    return db.insert('project_comments', data);
  },
};

module.exports = ProjectComment;
