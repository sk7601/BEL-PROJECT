const pool = require('../config/database');

async function dashboard() {
  try {
    const [userCount] = await pool.query(
      "SELECT COUNT(*) as count FROM users WHERE deleted_at IS NULL AND is_active = 1"
    );
    const [incStats] = await pool.query(
      "SELECT COUNT(*) as total, SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved, SUM(CASE WHEN status = 'pending_approval' THEN 1 ELSE 0 END) as pending, SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) as draft FROM inc_master WHERE deleted_at IS NULL"
    );
    const [projectStats] = await pool.query(
      "SELECT COUNT(*) as total, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active, SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed, SUM(CASE WHEN status = 'planning' THEN 1 ELSE 0 END) as planning FROM projects WHERE deleted_at IS NULL"
    );
    const [pendingApprovals] = await pool.query(
      "SELECT COUNT(*) as count FROM approval_requests WHERE status IN ('submitted','engineer_review') AND deleted_at IS NULL"
    );
    const [recentInc] = await pool.query(
      "SELECT i.id, i.inc_number, i.description, i.status, i.created_at, u.first_name, u.last_name FROM inc_master i LEFT JOIN users u ON i.created_by = u.id WHERE i.deleted_at IS NULL ORDER BY i.created_at DESC LIMIT 10"
    );
    const [recentProjects] = await pool.query(
      "SELECT p.id, p.project_code, p.name, p.status, p.progress, p.created_at, u.first_name, u.last_name FROM projects p LEFT JOIN users u ON p.manager_id = u.id WHERE p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 10"
    );
    const [departmentStats] = await pool.query(
      "SELECT d.id, d.name, d.code, COUNT(u.id) as user_count FROM departments d LEFT JOIN users u ON u.department_id = d.id AND u.deleted_at IS NULL AND u.is_active = 1 WHERE d.deleted_at IS NULL GROUP BY d.id ORDER BY d.name"
    );

    return {
      success: true,
      data: {
        users: { total: userCount[0].count },
        incs: incStats[0],
        projects: projectStats[0],
        pendingApprovals: pendingApprovals[0].count,
        recentIncs: recentInc,
        recentProjects,
        departments: departmentStats,
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function projects(filters = {}) {
  try {
    let where = 'WHERE p.deleted_at IS NULL';
    const params = [];

    if (filters.status) {
      where += ' AND p.status = ?';
      params.push(filters.status);
    }
    if (filters.departmentId) {
      where += ' AND p.department_id = ?';
      params.push(filters.departmentId);
    }
    if (filters.priority) {
      where += ' AND p.priority = ?';
      params.push(filters.priority);
    }
    if (filters.managerId) {
      where += ' AND p.manager_id = ?';
      params.push(filters.managerId);
    }
    if (filters.dateFrom) {
      where += ' AND p.start_date >= ?';
      params.push(filters.dateFrom);
    }
    if (filters.dateTo) {
      where += ' AND p.end_date <= ?';
      params.push(filters.dateTo);
    }

    const sql = `
      SELECT p.*, d.name as department_name,
             u.first_name as manager_first, u.last_name as manager_last,
             (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL) as task_count,
             (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id AND pm.left_at IS NULL) as member_count
      FROM projects p
      LEFT JOIN departments d ON p.department_id = d.id
      LEFT JOIN users u ON p.manager_id = u.id
      ${where}
      ORDER BY p.created_at DESC`;

    const [rows] = await pool.query(sql, params);

    return {
      success: true,
      data: {
        items: rows,
        total: rows.length,
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function inc(filters = {}) {
  try {
    let where = 'WHERE i.deleted_at IS NULL';
    const params = [];

    if (filters.status) {
      where += ' AND i.status = ?';
      params.push(filters.status);
    }
    if (filters.fscId) {
      where += ' AND i.fsc_id = ?';
      params.push(filters.fscId);
    }
    if (filters.departmentId) {
      where += ' AND EXISTS (SELECT 1 FROM inc_project_links ipl JOIN projects p ON ipl.project_id = p.id WHERE ipl.inc_id = i.id AND p.department_id = ?)';
      params.push(filters.departmentId);
    }
    if (filters.createdById) {
      where += ' AND i.created_by = ?';
      params.push(filters.createdById);
    }
    if (filters.dateFrom) {
      where += ' AND i.created_at >= ?';
      params.push(filters.dateFrom);
    }
    if (filters.dateTo) {
      where += ' AND i.created_at <= ?';
      params.push(filters.dateTo);
    }

    const sql = `
      SELECT i.*, fsc.fsc_code, fsc.description as fsc_description,
             u.first_name as created_by_first, u.last_name as created_by_last,
             approver.first_name as approved_by_first, approver.last_name as approved_by_last
      FROM inc_master i
      LEFT JOIN fsc_master fsc ON i.fsc_id = fsc.id
      LEFT JOIN users u ON i.created_by = u.id
      LEFT JOIN users approver ON i.approved_by = approver.id
      ${where}
      ORDER BY i.created_at DESC`;

    const [rows] = await pool.query(sql, params);

    return {
      success: true,
      data: {
        items: rows,
        total: rows.length,
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function exportExcel(type, filters = {}) {
  try {
    let data;
    if (type === 'projects') {
      const result = await projects(filters);
      data = result.data.items;
    } else if (type === 'inc') {
      const result = await inc(filters);
      data = result.data.items;
    } else {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid export type.' } };
    }

    return {
      success: true,
      data: {
        items: data,
        type,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function exportPdf(type, filters = {}) {
  try {
    let data;
    let title = '';
    let headers = [];

    if (type === 'projects') {
      const result = await projects(filters);
      data = result.data.items;
      title = 'Projects Report';
      headers = ['Code', 'Name', 'Status', 'Priority', 'Progress', 'Budget', 'Start Date', 'End Date'];
    } else if (type === 'inc') {
      const result = await inc(filters);
      data = result.data.items;
      title = 'INC Report';
      headers = ['INC Number', 'Description', 'Status', 'Revision', 'FSC', 'Created By', 'Created At'];
    } else {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid export type.' } };
    }

    const rows = data.map(item => {
      if (type === 'projects') {
        return [
          item.project_code || '',
          item.name || '',
          item.status || '',
          item.priority || '',
          item.progress != null ? `${item.progress}%` : '',
          item.budget != null ? Number(item.budget).toLocaleString() : '',
          item.start_date ? new Date(item.start_date).toLocaleDateString() : '',
          item.end_date ? new Date(item.end_date).toLocaleDateString() : '',
        ];
      }
      return [
        item.inc_number || '',
        (item.description || '').substring(0, 80),
        item.status || '',
        item.revision || '',
        item.fsc_code || '',
        item.created_by_first ? `${item.created_by_first} ${item.created_by_last || ''}` : '',
        item.created_at ? new Date(item.created_at).toLocaleDateString() : '',
      ];
    });

    let html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${title}</title>
        <style>
          body { font-family: Arial, sans-serif; font-size: 11px; }
          h1 { text-align: center; color: #333; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; }
          th { background: #1a3a5c; color: #fff; padding: 8px; text-align: left; }
          td { padding: 6px 8px; border-bottom: 1px solid #ddd; }
          tr:nth-child(even) { background: #f5f5f5; }
          .footer { text-align: center; margin-top: 20px; font-size: 10px; color: #888; }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
        <p>Generated: ${new Date().toLocaleString()}</p>
        <table>
          <thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
          <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
        <div class="footer">BEL Enterprise System - Confidential</div>
      </body>
      </html>`;

    return {
      success: true,
      data: {
        html,
        title,
        type,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

module.exports = { dashboard, projects, inc, exportExcel, exportPdf };
