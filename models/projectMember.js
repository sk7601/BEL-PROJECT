const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const ProjectMember = {
  async listByProject(projectId) {
    const sql = `
      SELECT pm.*, u.name, u.employee_id, u.email, r.name AS role_name, r.slug AS role_slug
      FROM project_members pm
      JOIN users u ON pm.user_id = u.id
      LEFT JOIN roles r ON u.role_id = r.id
      WHERE pm.project_id = ?
      ORDER BY u.name ASC
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async addMember(projectId, userId, role) {
    const existing = await db.fetchOne(
      'SELECT id FROM project_members WHERE project_id = ? AND user_id = ?',
      [projectId, userId]
    );
    if (existing) {
      return db.update('project_members', { role: role }, 'id = ?', [existing.id]);
    }
    return db.insert('project_members', { project_id: projectId, user_id: userId, role: role });
  },

  async removeMember(projectId, userId) {
    return db.delete('project_members', 'project_id = ? AND user_id = ?', [projectId, userId]);
  },

  async isMember(projectId, userId) {
    const sql = `SELECT id FROM project_members WHERE project_id = ? AND user_id = ? LIMIT 1`;
    const row = await db.fetchOne(sql, [projectId, userId]);
    return !!row;
  },
};

module.exports = ProjectMember;
