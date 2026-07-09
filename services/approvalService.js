const pool = require('../config/database');
const { addAuditLog } = require('./authService');

async function list(query, currentUser) {
  try {
    const page = parseInt(query.page) || 1;
    const perPage = parseInt(query.perPage) || 20;
    const offset = (page - 1) * perPage;
    const status = query.status || '';
    const entityType = query.entityType || '';
    const search = query.search || '';
    const sortBy = query.sortBy || 'created_at';
    const sortDir = (query.sortDir || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const allowedSort = ['created_at', 'title', 'status', 'priority', 'submitted_at'];
    if (!allowedSort.includes(sortBy)) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid sort field.' } };
    }

    let where = 'WHERE ar.deleted_at IS NULL';
    const params = [];

    if (!['admin', 'approver'].includes(currentUser.role)) {
      where += ' AND (ar.submitted_by = ? OR ar.engineer_id = ?)';
      params.push(currentUser.id, currentUser.id);
    }

    if (status) {
      where += ' AND ar.status = ?';
      params.push(status);
    }
    if (entityType) {
      where += ' AND ar.entity_type = ?';
      params.push(entityType);
    }
    if (search) {
      where += ' AND (ar.request_number LIKE ? OR ar.title LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s);
    }

    const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM approval_requests ar ${where}`, params);
    const total = countRows[0].total;

    const sql = `
      SELECT ar.*, u1.first_name as submitted_by_first, u1.last_name as submitted_by_last,
             u2.first_name as engineer_first, u2.last_name as engineer_last,
             u3.first_name as approver_first, u3.last_name as approver_last
      FROM approval_requests ar
      LEFT JOIN users u1 ON ar.submitted_by = u1.id
      LEFT JOIN users u2 ON ar.engineer_id = u2.id
      LEFT JOIN users u3 ON ar.approver_id = u3.id
      ${where}
      ORDER BY ar.${sortBy} ${sortDir}
      LIMIT ? OFFSET ?`;
    params.push(perPage, offset);

    const [rows] = await pool.query(sql, params);
    return {
      success: true,
      data: {
        items: rows,
        pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) },
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function get(id) {
  try {
    const [rows] = await pool.query(
      `SELECT ar.*, u1.first_name as submitted_by_first, u1.last_name as submitted_by_last,
              u2.first_name as engineer_first, u2.last_name as engineer_last,
              u3.first_name as approver_first, u3.last_name as approver_last
       FROM approval_requests ar
       LEFT JOIN users u1 ON ar.submitted_by = u1.id
       LEFT JOIN users u2 ON ar.engineer_id = u2.id
       LEFT JOIN users u3 ON ar.approver_id = u3.id
       WHERE ar.id = ? AND ar.deleted_at IS NULL`,
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Approval request not found.' } };
    }
    const approval = rows[0];

    const [history] = await pool.query(
      `SELECT ah.*, u.first_name, u.last_name
       FROM approval_history ah
       LEFT JOIN users u ON ah.acted_by = u.id
       WHERE ah.approval_id = ?
       ORDER BY ah.acted_at DESC`,
      [id]
    );
    approval.history = history;

    return { success: true, data: approval };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function create(input, userId) {
  try {
    const { entityType, entityId, incId, title, description, priority, suggestedIncData } = input;

    if (!entityType || !entityId || !title) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'entityType, entityId, and title are required.' } };
    }

    const prefix = entityType === 'inc' ? 'APR-INC' : entityType === 'project' ? 'APR-PRJ' : 'APR-DOC';
    const [lastRow] = await pool.query(
      `SELECT COUNT(*) as cnt FROM approval_requests WHERE request_number LIKE ?`,
      [`${prefix}-%`]
    );
    const seq = String(lastRow[0].cnt + 1).padStart(4, '0');
    const requestNumber = `${prefix}-${seq}`;

    const [result] = await pool.query(
      `INSERT INTO approval_requests (request_number, entity_type, entity_id, inc_id, title, description, status, priority, submitted_by, suggested_inc_data)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
      [requestNumber, entityType, entityId, incId || null, title, description || null,
       priority || 'medium', userId, suggestedIncData ? JSON.stringify(suggestedIncData) : null]
    );

    await addAuditLog(userId, 'APPROVAL_CREATED', 'approval', 'approval', result.insertId, null,
      { requestNumber, title }, null, null, `Approval request ${requestNumber} created`);

    return { success: true, data: { id: result.insertId, requestNumber, message: 'Approval request created.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function submit(id, userId) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Approval request not found.' } };
    }
    const approval = rows[0];
    if (approval.status !== 'draft') {
      return { success: false, error: { code: 'INVALID_STATE', message: 'Only draft requests can be submitted.' } };
    }

    await pool.query(
      "UPDATE approval_requests SET status = 'submitted', submitted_at = NOW() WHERE id = ?",
      [id]
    );

    await addHistory(id, approval.status, 'submitted', 'submit', null, userId, 'Request submitted');

    await addAuditLog(userId, 'APPROVAL_SUBMITTED', 'approval', 'approval', id,
      { status: approval.status }, { status: 'submitted' }, null, null, `Approval ${approval.request_number} submitted`);

    return { success: true, data: { message: 'Approval request submitted.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function review(id, input, userId) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Approval request not found.' } };
    }
    const approval = rows[0];
    if (approval.status !== 'submitted') {
      return { success: false, error: { code: 'INVALID_STATE', message: 'Only submitted requests can be reviewed.' } };
    }

    const { comments, changes } = input;

    await pool.query(
      "UPDATE approval_requests SET status = 'engineer_review', engineer_id = ?, engineer_reviewed_at = NOW() WHERE id = ?",
      [userId, id]
    );

    await addHistory(id, approval.status, 'engineer_review', 'review', comments, userId, changes ? JSON.stringify(changes) : null);

    await addAuditLog(userId, 'APPROVAL_REVIEWED', 'approval', 'approval', id,
      { status: approval.status }, { status: 'engineer_review' }, null, null, `Approval ${approval.request_number} reviewed`);

    return { success: true, data: { message: 'Approval request reviewed.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function approve(id, input, userId) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Approval request not found.' } };
    }
    const approval = rows[0];
    if (!['submitted', 'engineer_review'].includes(approval.status)) {
      return { success: false, error: { code: 'INVALID_STATE', message: 'Request cannot be approved in its current state.' } };
    }

    const { comments } = input;

    await pool.query(
      "UPDATE approval_requests SET status = 'approved', approver_id = ?, decided_at = NOW() WHERE id = ?",
      [userId, id]
    );

    if (approval.inc_id) {
      await pool.query(
        "UPDATE inc_master SET status = 'approved', approved_by = ?, approved_at = NOW() WHERE id = ?",
        [userId, approval.inc_id]
      );
    }

    await addHistory(id, approval.status, 'approved', 'approve', comments, userId, null);

    await addAuditLog(userId, 'APPROVAL_APPROVED', 'approval', 'approval', id,
      { status: approval.status }, { status: 'approved' }, null, null, `Approval ${approval.request_number} approved`);

    return { success: true, data: { message: 'Approval request approved.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function reject(id, input, userId) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Approval request not found.' } };
    }
    const approval = rows[0];
    if (!['submitted', 'engineer_review'].includes(approval.status)) {
      return { success: false, error: { code: 'INVALID_STATE', message: 'Request cannot be rejected in its current state.' } };
    }

    const { comments } = input;
    if (!comments) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Rejection reason is required.' } };
    }

    await pool.query(
      "UPDATE approval_requests SET status = 'rejected', approver_id = ?, decided_at = NOW() WHERE id = ?",
      [userId, id]
    );

    await addHistory(id, approval.status, 'rejected', 'reject', comments, userId, null);

    await addAuditLog(userId, 'APPROVAL_REJECTED', 'approval', 'approval', id,
      { status: approval.status }, { status: 'rejected', reason: comments }, null, null, `Approval ${approval.request_number} rejected`);

    return { success: true, data: { message: 'Approval request rejected.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function modify(id, input, userId) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM approval_requests WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Approval request not found.' } };
    }
    const approval = rows[0];
    if (!['submitted', 'engineer_review'].includes(approval.status)) {
      return { success: false, error: { code: 'INVALID_STATE', message: 'Request cannot be modified in its current state.' } };
    }

    const { comments, changes } = input;

    await pool.query(
      "UPDATE approval_requests SET status = 'modified', approver_id = ?, decided_at = NOW(), suggested_inc_data = ? WHERE id = ?",
      [userId, changes ? JSON.stringify(changes) : approval.suggested_inc_data, id]
    );

    if (approval.inc_id && changes) {
      const incChanges = {};
      if (changes.fscId) incChanges.fsc_id = changes.fscId;
      if (changes.clqlId) incChanges.clql_id = changes.clqlId;
      if (changes.nsnId) incChanges.nsn_id = changes.nsnId;
      if (changes.description) incChanges.description = changes.description;
      if (changes.belPartNumber) incChanges.bel_part_number = changes.belPartNumber;
      if (changes.sapCode) incChanges.sap_code = changes.sapCode;

      if (Object.keys(incChanges).length > 0) {
        incChanges.updated_by = userId;
        const setClauses = Object.keys(incChanges).map(k => `${k} = ?`).join(', ');
        const vals = Object.values(incChanges);
        vals.push(approval.inc_id);
        await pool.query(`UPDATE inc_master SET ${setClauses} WHERE id = ?`, vals);
      }
    }

    await addHistory(id, approval.status, 'modified', 'modify', comments, userId, changes ? JSON.stringify(changes) : null);

    await addAuditLog(userId, 'APPROVAL_MODIFIED', 'approval', 'approval', id,
      { status: approval.status }, { status: 'modified', changes }, null, null, `Approval ${approval.request_number} modified`);

    return { success: true, data: { message: 'Approval request modified and approved.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function pendingCount() {
  try {
    const [rows] = await pool.query(
      "SELECT COUNT(*) as count FROM approval_requests WHERE status IN ('submitted', 'engineer_review') AND deleted_at IS NULL"
    );
    return { success: true, data: { count: rows[0].count } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getByIncId(incId) {
  try {
    const [rows] = await pool.query(
      `SELECT ar.*, u1.first_name as submitted_by_first, u1.last_name as submitted_by_last,
              u2.first_name as engineer_first, u2.last_name as engineer_last,
              u3.first_name as approver_first, u3.last_name as approver_last
       FROM approval_requests ar
       LEFT JOIN users u1 ON ar.submitted_by = u1.id
       LEFT JOIN users u2 ON ar.engineer_id = u2.id
       LEFT JOIN users u3 ON ar.approver_id = u3.id
       WHERE ar.inc_id = ? AND ar.deleted_at IS NULL
       ORDER BY ar.created_at DESC`,
      [incId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function addHistory(approvalId, fromStatus, toStatus, action, comments, userId, changesMade) {
  await pool.query(
    `INSERT INTO approval_history (approval_id, from_status, to_status, action, comments, changes_made, acted_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [approvalId, fromStatus, toStatus, action, comments || null, changesMade || null, userId]
  );
}

module.exports = { list, get, create, submit, review, approve, reject, modify, pendingCount, getByIncId };
