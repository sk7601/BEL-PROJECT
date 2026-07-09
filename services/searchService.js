const pool = require('../config/database');

async function search(query, filters, page = 1, perPage = 20) {
  try {
    const q = (query || '').trim();
    if (!q) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Search query is required.' } };
    }

    const offset = (page - 1) * perPage;
    const searchTerm = `%${q}%`;
    const types = filters && filters.types ? (Array.isArray(filters.types) ? filters.types : [filters.types]) : ['inc', 'project', 'drawing', 'nsn'];

    const results = [];
    let totalCount = 0;

    if (types.includes('inc')) {
      let where = 'WHERE i.deleted_at IS NULL AND (i.inc_number LIKE ? OR i.description LIKE ? OR i.bel_part_number LIKE ? OR i.sap_code LIKE ? OR i.keywords LIKE ?)';
      const params = [searchTerm, searchTerm, searchTerm, searchTerm, searchTerm];

      if (filters && filters.incStatus) {
        where += ' AND i.status = ?';
        params.push(filters.incStatus);
      }

      const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM inc_master i ${where}`, params);
      totalCount += countRows[0].total;

      const [rows] = await pool.query(
        `SELECT i.id, i.inc_number as title, i.description, i.status, i.revision,
                'inc' as type, i.created_at
         FROM inc_master i ${where}
         ORDER BY i.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, perPage, offset]
      );
      results.push(...rows.map(r => ({ ...r, label: `${r.title} - ${r.description ? r.description.substring(0, 100) : ''}` })));
    }

    if (types.includes('project')) {
      let where = 'WHERE p.deleted_at IS NULL AND (p.project_code LIKE ? OR p.name LIKE ? OR p.description LIKE ?)';
      const params = [searchTerm, searchTerm, searchTerm];

      if (filters && filters.projectStatus) {
        where += ' AND p.status = ?';
        params.push(filters.projectStatus);
      }

      const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM projects p ${where}`, params);
      totalCount += countRows[0].total;

      const [rows] = await pool.query(
        `SELECT p.id, p.project_code as title, p.name as description, p.status,
                'project' as type, p.created_at
         FROM projects p ${where}
         ORDER BY p.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, perPage, offset]
      );
      results.push(...rows.map(r => ({ ...r, label: `${r.title} - ${r.description || ''}` })));
    }

    if (types.includes('drawing')) {
      const [countRows] = await pool.query(
        `SELECT COUNT(*) as total FROM drawings
         WHERE deleted_at IS NULL AND (drawing_number LIKE ? OR title LIKE ? OR description LIKE ?)`,
        [searchTerm, searchTerm, searchTerm]
      );
      totalCount += countRows[0].total;

      const [rows] = await pool.query(
        `SELECT id, drawing_number as title, title as description, revision as status,
                'drawing' as type, created_at
         FROM drawings
         WHERE deleted_at IS NULL AND (drawing_number LIKE ? OR title LIKE ? OR description LIKE ?)
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
        [searchTerm, searchTerm, searchTerm, perPage, offset]
      );
      results.push(...rows.map(r => ({ ...r, label: `${r.title} - ${r.description || ''}` })));
    }

    if (types.includes('nsn')) {
      const [countRows] = await pool.query(
        `SELECT COUNT(*) as total FROM nsn_master
         WHERE deleted_at IS NULL AND (nsn_number LIKE ? OR description LIKE ?)`,
        [searchTerm, searchTerm]
      );
      totalCount += countRows[0].total;

      const [rows] = await pool.query(
        `SELECT id, nsn_number as title, description, 'active' as status,
                'nsn' as type, created_at
         FROM nsn_master
         WHERE deleted_at IS NULL AND (nsn_number LIKE ? OR description LIKE ?)
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
        [searchTerm, searchTerm, perPage, offset]
      );
      results.push(...rows.map(r => ({ ...r, label: `${r.title} - ${r.description || ''}` })));
    }

    results.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    return {
      success: true,
      data: {
        items: results.slice(0, perPage),
        pagination: { page, perPage, total: totalCount, totalPages: Math.ceil(totalCount / perPage) },
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function autocomplete(query) {
  try {
    const q = (query || '').trim();
    if (!q || q.length < 2) {
      return { success: true, data: [] };
    }
    const searchTerm = `%${q}%`;
    const results = [];

    const [incs] = await pool.query(
      `SELECT id, inc_number as value, CONCAT(inc_number, ' - ', SUBSTRING(description, 1, 80)) as label, 'inc' as type
       FROM inc_master WHERE deleted_at IS NULL AND (inc_number LIKE ? OR description LIKE ? OR bel_part_number LIKE ?)
       LIMIT 5`,
      [searchTerm, searchTerm, searchTerm]
    );
    results.push(...incs);

    const [projects] = await pool.query(
      `SELECT id, project_code as value, CONCAT(project_code, ' - ', name) as label, 'project' as type
       FROM projects WHERE deleted_at IS NULL AND (project_code LIKE ? OR name LIKE ?)
       LIMIT 5`,
      [searchTerm, searchTerm]
    );
    results.push(...projects);

    const [drawings] = await pool.query(
      `SELECT id, drawing_number as value, CONCAT(drawing_number, ' - ', title) as label, 'drawing' as type
       FROM drawings WHERE deleted_at IS NULL AND (drawing_number LIKE ? OR title LIKE ?)
       LIMIT 3`,
      [searchTerm, searchTerm]
    );
    results.push(...drawings);

    const [nsns] = await pool.query(
      `SELECT id, nsn_number as value, CONCAT(nsn_number, ' - ', SUBSTRING(description, 1, 80)) as label, 'nsn' as type
       FROM nsn_master WHERE deleted_at IS NULL AND (nsn_number LIKE ? OR description LIKE ?)
       LIMIT 3`,
      [searchTerm, searchTerm]
    );
    results.push(...nsns);

    return { success: true, data: results.slice(0, 10) };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getRecent(userId) {
  try {
    const [rows] = await pool.query(
      `SELECT DISTINCT query, search_type, MAX(created_at) as last_searched, COUNT(*) as search_count
       FROM search_history
       WHERE user_id = ?
       GROUP BY query, search_type
       ORDER BY last_searched DESC
       LIMIT 20`,
      [userId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function saveSearch(userId, query, searchType, resultCount) {
  try {
    await pool.query(
      'INSERT INTO search_history (user_id, query, search_type, result_count) VALUES (?, ?, ?, ?)',
      [userId, query, searchType || null, resultCount || 0]
    );
    return { success: true };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function clearRecent(userId) {
  try {
    await pool.query('DELETE FROM search_history WHERE user_id = ?', [userId]);
    return { success: true, data: { message: 'Search history cleared.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

module.exports = { search, autocomplete, getRecent, saveSearch, clearRecent };
