const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const ProjectTask = {
  async find(id) {
    const sql = `SELECT * FROM project_tasks WHERE id = ? AND deleted_at IS NULL`;
    return db.fetchOne(sql, [id]);
  },

  async findWithDetails(id) {
    const sql = `
      SELECT t.*,
        u1.name AS assigned_to_name, u1.employee_id AS assigned_to_employee_id,
        u2.name AS created_by_name
      FROM project_tasks t
      LEFT JOIN users u1 ON t.assigned_to = u1.id
      LEFT JOIN users u2 ON t.created_by = u2.id
      WHERE t.id = ? AND t.deleted_at IS NULL
    `;
    return db.fetchOne(sql, [id]);
  },

  async listByProject(projectId) {
    const sql = `
      SELECT t.*,
        u1.name AS assigned_to_name, u1.employee_id AS assigned_to_employee_id,
        u2.name AS created_by_name,
        (SELECT JSON_ARRAYAGG(
          JSON_OBJECT('id', td.id, 'depends_on_task_id', td.depends_on_task_id, 'type', td.type, 'title', pt.title)
        ) FROM task_dependencies td
        LEFT JOIN project_tasks pt ON td.depends_on_task_id = pt.id
        WHERE td.task_id = t.id) AS dependencies
      FROM project_tasks t
      LEFT JOIN users u1 ON t.assigned_to = u1.id
      LEFT JOIN users u2 ON t.created_by = u2.id
      WHERE t.project_id = ? AND t.deleted_at IS NULL
      ORDER BY t.sort_order ASC, t.due_date ASC, t.created_at ASC
    `;
    return db.fetchAll(sql, [projectId]);
  },

  async create(data) {
    const id = await db.insert('project_tasks', data);
    await this.recalculateProjectProgress(data.project_id);
    return id;
  },

  async update(id, data) {
    const task = await this.find(id);
    const affected = await db.update('project_tasks', data, 'id = ?', [id]);
    if (task) {
      await this.recalculateProjectProgress(task.project_id);
    }
    return affected;
  },

  async delete(id) {
    const task = await this.find(id);
    const affected = await db.update('project_tasks', { deleted_at: new Date() }, 'id = ?', [id]);
    if (task) {
      await this.recalculateProjectProgress(task.project_id);
    }
    return affected;
  },

  async addDependency(taskId, dependsOnTaskId, type = 'finish_to_start') {
    return db.insert('task_dependencies', {
      task_id: taskId,
      depends_on_task_id: dependsOnTaskId,
      type: type,
    });
  },

  async recalculateProjectProgress(projectId) {
    const stats = await db.fetchOne(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'not_started' THEN 1 ELSE 0 END) AS not_started
      FROM project_tasks
      WHERE project_id = ? AND deleted_at IS NULL`,
      [projectId]
    );

    if (!stats || stats.total === 0) {
      return db.update('projects', { progress: 0 }, 'id = ?', [projectId]);
    }

    const weights = { completed: 100, in_progress: 50, not_started: 0 };
    let weightedSum = 0;
    for (const [status, weight] of Object.entries(weights)) {
      weightedSum += (stats[status] || 0) * weight;
    }
    const progress = Math.round(weightedSum / stats.total);

    return db.update('projects', { progress: progress }, 'id = ?', [projectId]);
  },
};

module.exports = ProjectTask;
