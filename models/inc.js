const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Inc = {
  async findWithDetails(id) {
    const sql = `
      SELECT i.*,
        u1.name AS created_by_name, u1.employee_id AS created_by_employee_id,
        u2.name AS assigned_engineer_name, u2.employee_id AS assigned_engineer_employee_id,
        d.name AS department_name
      FROM incs i
      LEFT JOIN users u1 ON i.created_by = u1.id
      LEFT JOIN users u2 ON i.assigned_engineer_id = u2.id
      LEFT JOIN departments d ON i.department_id = d.id
      WHERE i.id = ?
    `;
    return db.fetchOne(sql, [id]);
  },

  async findByNumber(incNumber, revision = null) {
    if (revision !== null) {
      return db.fetchOne('SELECT * FROM incs WHERE inc_number = ? AND revision = ?', [incNumber, revision]);
    }
    const sql = `SELECT * FROM incs WHERE inc_number = ? ORDER BY revision DESC LIMIT 1`;
    return db.fetchOne(sql, [incNumber]);
  },

  async listInc(filters = {}, page = 1, perPage = 20) {
    const conditions = ['i.deleted_at IS NULL'];
    const params = [];

    if (filters.search) {
      conditions.push('(i.inc_number LIKE ? OR i.title LIKE ? OR i.description LIKE ?)');
      const like = `%${filters.search}%`;
      params.push(like, like, like);
    }
    if (filters.status) {
      conditions.push('i.status = ?');
      params.push(filters.status);
    }
    if (filters.department_id) {
      conditions.push('i.department_id = ?');
      params.push(filters.department_id);
    }
    if (filters.created_by) {
      conditions.push('i.created_by = ?');
      params.push(filters.created_by);
    }
    if (filters.assigned_engineer_id) {
      conditions.push('i.assigned_engineer_id = ?');
      params.push(filters.assigned_engineer_id);
    }
    if (filters.priority) {
      conditions.push('i.priority = ?');
      params.push(filters.priority);
    }
    if (filters.date_from) {
      conditions.push('i.created_at >= ?');
      params.push(filters.date_from);
    }
    if (filters.date_to) {
      conditions.push('i.created_at <= ?');
      params.push(filters.date_to);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * perPage;

    const countSql = `SELECT COUNT(*) AS total FROM incs i ${where}`;
    const countResult = await db.fetchOne(countSql, params);
    const total = countResult ? countResult.total : 0;

    const sql = `
      SELECT i.*,
        u1.name AS created_by_name, u1.employee_id AS created_by_employee_id,
        u2.name AS assigned_engineer_name, u2.employee_id AS assigned_engineer_employee_id,
        d.name AS department_name
      FROM incs i
      LEFT JOIN users u1 ON i.created_by = u1.id
      LEFT JOIN users u2 ON i.assigned_engineer_id = u2.id
      LEFT JOIN departments d ON i.department_id = d.id
      ${where}
      ORDER BY i.updated_at DESC, i.created_at DESC
      LIMIT ? OFFSET ?
    `;
    const rows = await db.fetchAll(sql, [...params, perPage, offset]);

    return { rows, total, page, perPage, totalPages: Math.ceil(total / perPage) };
  },

  async create(data) {
    return db.insert('incs', data);
  },

  async update(id, data) {
    return db.update('incs', data, 'id = ?', [id]);
  },

  async delete(id) {
    return db.update('incs', { deleted_at: new Date() }, 'id = ?', [id]);
  },

  async incNumberExists(incNumber, revision, excludeId = null) {
    if (excludeId) {
      const sql = `SELECT id FROM incs WHERE inc_number = ? AND revision = ? AND id != ? AND deleted_at IS NULL LIMIT 1`;
      const row = await db.fetchOne(sql, [incNumber, revision, excludeId]);
      return !!row;
    }
    const sql = `SELECT id FROM incs WHERE inc_number = ? AND revision = ? AND deleted_at IS NULL LIMIT 1`;
    const row = await db.fetchOne(sql, [incNumber, revision]);
    return !!row;
  },

  async getMrcValues(incId) {
    const sql = `
      SELECT im.*, mm.mrc_code, mm.description AS mrc_description
      FROM inc_mrc_values im
      LEFT JOIN mrc_master mm ON im.mrc_id = mm.id
      WHERE im.inc_id = ?
    `;
    return db.fetchAll(sql, [incId]);
  },

  async saveMrcValues(incId, mrcValues) {
    await db.delete('inc_mrc_values', 'inc_id = ?', [incId]);
    if (mrcValues && mrcValues.length > 0) {
      for (const val of mrcValues) {
        await db.insert('inc_mrc_values', {
          inc_id: incId,
          mrc_id: val.mrc_id,
          mrc_value: val.mrc_value,
          remarks: val.remarks || null,
        });
      }
    }
  },

  async getLinkedProjects(incId) {
    const sql = `
      SELECT p.*, ip.notes AS link_notes, ip.created_at AS linked_at, u.name AS linked_by_name
      FROM inc_projects ip
      JOIN projects p ON ip.project_id = p.id
      LEFT JOIN users u ON ip.created_by = u.id
      WHERE ip.inc_id = ?
    `;
    return db.fetchAll(sql, [incId]);
  },

  async linkProject(incId, projectId, userId, notes = null) {
    return db.insert('inc_projects', {
      inc_id: incId,
      project_id: projectId,
      created_by: userId,
      notes: notes,
    });
  },

  async getStats() {
    const sql = `
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft,
        SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted,
        SUM(CASE WHEN status = 'engineer_review' THEN 1 ELSE 0 END) AS engineer_review,
        SUM(CASE WHEN status = 'pending_approval' THEN 1 ELSE 0 END) AS pending_approval,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
        SUM(CASE WHEN status = 'obsolete' THEN 1 ELSE 0 END) AS obsolete
      FROM incs
      WHERE deleted_at IS NULL
    `;
    return db.fetchOne(sql);
  },

  async searchFulltext(query, limit = 20) {
    const sql = `
      SELECT i.id, i.inc_number, i.revision, i.title, i.status,
        u.name AS created_by_name
      FROM incs i
      LEFT JOIN users u ON i.created_by = u.id
      WHERE i.deleted_at IS NULL
        AND (i.inc_number LIKE ? OR i.title LIKE ?)
      ORDER BY i.inc_number ASC
      LIMIT ?
    `;
    const like = `%${query}%`;
    return db.fetchAll(sql, [like, like, limit]);
  },
};

module.exports = Inc;
