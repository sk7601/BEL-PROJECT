const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Project = {
  async findWithDetails(id) {
    const sql = `
      SELECT p.*,
        u1.name AS created_by_name, u1.employee_id AS created_by_employee_id,
        u2.name AS manager_name, u2.employee_id AS manager_employee_id,
        d.name AS department_name,
        v.name AS vendor_name
      FROM projects p
      LEFT JOIN users u1 ON p.created_by = u1.id
      LEFT JOIN users u2 ON p.manager_id = u2.id
      LEFT JOIN departments d ON p.department_id = d.id
      LEFT JOIN vendors v ON p.vendor_id = v.id
      WHERE p.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async listProjects(filters = {}, page = 1, perPage = 20, userId = null, viewAll = false) {
    const conditions = ['p.deleted_at IS NULL'];
    const params = [];

    if (!viewAll && userId) {
      conditions.push('(p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm2 WHERE pm2.project_id = p.id AND pm2.user_id = ?))');
      params.push(userId, userId);
    }

    if (filters.search) {
      conditions.push('(p.code LIKE ? OR p.title LIKE ? OR p.description LIKE ?)');
      const like = `%${filters.search}%`;
      params.push(like, like, like);
    }
    if (filters.status) {
      conditions.push('p.status = ?');
      params.push(filters.status);
    }
    if (filters.department_id) {
      conditions.push('p.department_id = ?');
      params.push(filters.department_id);
    }
    if (filters.manager_id) {
      conditions.push('p.manager_id = ?');
      params.push(filters.manager_id);
    }
    if (filters.priority) {
      conditions.push('p.priority = ?');
      params.push(filters.priority);
    }
    if (filters.vendor_id) {
      conditions.push('p.vendor_id = ?');
      params.push(filters.vendor_id);
    }
    if (filters.date_from) {
      conditions.push('p.start_date >= ?');
      params.push(filters.date_from);
    }
    if (filters.date_to) {
      conditions.push('p.end_date <= ?');
      params.push(filters.date_to);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * perPage;

    const countSql = `SELECT COUNT(*) AS total FROM projects p ${where}`;
    const countResult = await db.fetchOne(countSql, params);
    const total = countResult ? countResult.total : 0;

    const sql = `
      SELECT p.*,
        u1.name AS manager_name, u1.employee_id AS manager_employee_id,
        d.name AS department_name,
        v.name AS vendor_name,
        (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS member_count,
        (SELECT COUNT(*) FROM project_tasks pt WHERE pt.project_id = p.id AND pt.deleted_at IS NULL) AS task_count
      FROM projects p
      LEFT JOIN users u1 ON p.manager_id = u1.id
      LEFT JOIN departments d ON p.department_id = d.id
      LEFT JOIN vendors v ON p.vendor_id = v.id
      ${where}
      ORDER BY p.updated_at DESC, p.created_at DESC
      LIMIT ? OFFSET ?
    `;
    const rows = await db.fetchAll(sql, [...params, perPage, offset]);

    return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
  },

  async create(data) {
    return db.insert('projects', data);
  },

  async update(id, data) {
    return db.update('projects', data, 'id = ?', [id]);
  },

  async delete(id) {
    return db.update('projects', { deleted_at: new Date() }, 'id = ?', [id]);
  },

  async codeExists(code, excludeId = null) {
    if (excludeId) {
      const sql = `SELECT id FROM projects WHERE code = ? AND id != ? AND deleted_at IS NULL LIMIT 1`;
      const row = await db.fetchOne(sql, [code, excludeId]);
      return !!row;
    }
    const sql = `SELECT id FROM projects WHERE code = ? AND deleted_at IS NULL LIMIT 1`;
    const row = await db.fetchOne(sql, [code]);
    return !!row;
  },

  async countForUser(userId, viewAll = false) {
    if (viewAll) {
      const sql = `SELECT COUNT(*) AS total FROM projects WHERE deleted_at IS NULL`;
      const row = await db.fetchOne(sql);
      return row ? row.total : 0;
    }
    const sql = `
      SELECT COUNT(*) AS total FROM projects p
      WHERE p.deleted_at IS NULL
        AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))
    `;
    const row = await db.fetchOne(sql, [userId, userId]);
    return row ? row.total : 0;
  },

  async countByStatus(userId, viewAll = false) {
    let sql;
    if (viewAll) {
      sql = `
        SELECT status, COUNT(*) AS count
        FROM projects
        WHERE deleted_at IS NULL
        GROUP BY status
      `;
      return db.fetchAll(sql);
    }
    sql = `
      SELECT p.status, COUNT(*) AS count
      FROM projects p
      WHERE p.deleted_at IS NULL
        AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))
      GROUP BY p.status
    `;
    return db.fetchAll(sql, [userId, userId]);
  },

  async isMemberOrManager(projectId, userId) {
    const sql = `
      SELECT p.id FROM projects p
      WHERE p.id = ? AND p.deleted_at IS NULL
        AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))
      LIMIT 1
    `;
    const row = await db.fetchOne(sql, [projectId, userId, userId]);
    return !!row;
  },

  async searchFulltext(query, limit = 20) {
    const sql = `
      SELECT p.id, p.code, p.title, p.status,
        u.name AS manager_name
      FROM projects p
      LEFT JOIN users u ON p.manager_id = u.id
      WHERE p.deleted_at IS NULL
        AND (p.code LIKE ? OR p.title LIKE ?)
      ORDER BY p.code ASC
      LIMIT ?
    `;
    const like = `%${query}%`;
    return db.fetchAll(sql, [like, like, limit]);
  },
};

module.exports = Project;
