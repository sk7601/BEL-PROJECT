const pool = require('../config/database');
const { addAuditLog } = require('./authService');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'documents');

async function list(query) {
  try {
    const page = parseInt(query.page) || 1;
    const perPage = parseInt(query.perPage) || 20;
    const offset = (page - 1) * perPage;
    const search = query.search || '';
    const entityType = query.entityType || '';
    const sortBy = query.sortBy || 'created_at';
    const sortDir = (query.sortDir || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const allowedSort = ['created_at', 'title', 'file_name', 'version'];
    if (!allowedSort.includes(sortBy)) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid sort field.' } };
    }

    let where = 'WHERE d.deleted_at IS NULL';
    const params = [];

    if (search) {
      where += ' AND (d.title LIKE ? OR d.description LIKE ? OR d.file_name LIKE ? OR d.document_number LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }
    if (entityType) {
      where += ' AND d.entity_type = ?';
      params.push(entityType);
    }

    const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM documents d ${where}`, params);
    const total = countRows[0].total;

    const sql = `
      SELECT d.*, u.first_name as uploaded_by_first, u.last_name as uploaded_by_last
      FROM documents d
      LEFT JOIN users u ON d.uploaded_by = u.id
      ${where}
      ORDER BY d.${sortBy} ${sortDir}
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
      `SELECT d.*, u.first_name as uploaded_by_first, u.last_name as uploaded_by_last
       FROM documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.id = ? AND d.deleted_at IS NULL`,
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } };
    }
    return { success: true, data: rows[0] };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function upload(file, input, userId) {
  try {
    if (!file) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'File is required.' } };
    }

    const { title, description, entityType, entityId, incId, projectId } = input;
    if (!title) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Title is required.' } };
    }

    if (!fs.existsSync(UPLOAD_DIR)) {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    }

    const fileHash = crypto.createHash('sha256').update(fs.readFileSync(file.path)).digest('hex');
    const ext = path.extname(file.originalname);
    const storedName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    const filePath = path.join(UPLOAD_DIR, storedName);

    fs.renameSync(file.path, filePath);

    const [result] = await pool.query(
      `INSERT INTO documents (title, description, file_name, file_path, file_size, mime_type, file_hash,
        entity_type, entity_id, inc_id, project_id, version, is_current, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`,
      [title, description || null, file.originalname, filePath, file.size || 0,
       file.mimetype || null, fileHash, entityType || null, entityId || null,
       incId || null, projectId || null, userId]
    );
    const docId = result.insertId;

    await addAuditLog(userId, 'DOCUMENT_UPLOADED', 'document', 'document', docId, null,
      { title, fileName: file.originalname, fileSize: file.size }, null, null, 'Document uploaded');

    return { success: true, data: { id: docId, message: 'Document uploaded successfully.' } };
  } catch (err) {
    if (file && file.path && fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function deleteDoc(id, userId) {
  try {
    const [existing] = await pool.query(
      'SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Document not found.' } };
    }
    const doc = existing[0];

    if (doc.file_path && fs.existsSync(doc.file_path)) {
      fs.unlinkSync(doc.file_path);
    }

    await pool.query('UPDATE documents SET deleted_at = NOW() WHERE id = ?', [id]);

    await addAuditLog(userId, 'DOCUMENT_DELETED', 'document', 'document', id, doc, null, null, null, 'Document deleted');

    return { success: true, data: { message: 'Document deleted.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getByIncId(incId) {
  try {
    const [rows] = await pool.query(
      `SELECT d.*, u.first_name as uploaded_by_first, u.last_name as uploaded_by_last
       FROM documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.inc_id = ? AND d.deleted_at IS NULL
       ORDER BY d.created_at DESC`,
      [incId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getByProjectId(projectId) {
  try {
    const [rows] = await pool.query(
      `SELECT d.*, u.first_name as uploaded_by_first, u.last_name as uploaded_by_last
       FROM documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.project_id = ? AND d.deleted_at IS NULL
       ORDER BY d.created_at DESC`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

module.exports = { list, get, upload, delete: deleteDoc, getByIncId, getByProjectId };
