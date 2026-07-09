const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const ProjectActivity = {
  async listByProject(projectId) {
    const sql = `
      SELECT a.*, u.name AS user_name, u.employee_id AS user_employee_id
      FROM project_activities a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.project_id = ?
      ORDER BY a.created_at DESC
      LIMIT 100
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async log(projectId, action, userId, entityType = null, entityId = null, details = null) {
    return db.insert('project_activities', {
      project_id: projectId,
      action: action,
      user_id: userId,
      entity_type: entityType,
      entity_id: entityId,
      details: details,
    });
  },

  async addTimelineEvent(projectId, eventType, title, description = null, referenceId = null, userId = null) {
    return db.insert('project_timeline', {
      project_id: projectId,
      event_type: eventType,
      title: title,
      description: description,
      reference_id: referenceId,
      user_id: userId,
    });
  },

  async getTimeline(projectId) {
    const sql = `
      SELECT t.*, u.name AS user_name
      FROM project_timeline t
      LEFT JOIN users u ON t.user_id = u.id
      WHERE t.project_id = ?
      ORDER BY t.created_at DESC
      LIMIT 100
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async getGanttData(projectId) {
    const tasks = await db.fetchAll(
      `SELECT id, title, start_date, due_date, progress, status, sort_order
       FROM project_tasks
       WHERE project_id = ? AND deleted_at IS NULL
       ORDER BY sort_order ASC, start_date ASC`,
      [projectId]
    );

    const dependencies = await db.fetchAll(
      `SELECT td.task_id, td.depends_on_task_id, td.type
       FROM task_dependencies td
       JOIN project_tasks t ON td.task_id = t.id
       WHERE t.project_id = ? AND t.deleted_at IS NULL`,
      [projectId]
    );

    return { tasks, dependencies };
  },
};

module.exports = ProjectActivity;
