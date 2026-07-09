const pool = require('../config/database');

async function list(userId, page = 1, perPage = 20) {
  try {
    const offset = (page - 1) * perPage;

    const [countRows] = await pool.query(
      'SELECT COUNT(*) as total FROM notifications WHERE user_id = ?',
      [userId]
    );
    const total = countRows[0].total;

    const [rows] = await pool.query(
      `SELECT * FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [userId, perPage, offset]
    );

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

async function create(notification) {
  try {
    const { userId, type, title, message, link, referenceType, referenceId } = notification;
    if (!userId || !title || !message) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'userId, title, and message are required.' } };
    }
    const [result] = await pool.query(
      `INSERT INTO notifications (user_id, type, title, message, link, reference_type, reference_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, type || 'system', title, message, link || null, referenceType || null, referenceId || null]
    );
    return { success: true, data: { id: result.insertId } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function markRead(notificationId, userId) {
  try {
    const [result] = await pool.query(
      'UPDATE notifications SET is_read = 1, read_at = NOW() WHERE id = ? AND user_id = ?',
      [notificationId, userId]
    );
    if (result.affectedRows === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Notification not found.' } };
    }
    return { success: true, data: { message: 'Notification marked as read.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function markAllRead(userId) {
  try {
    await pool.query(
      'UPDATE notifications SET is_read = 1, read_at = NOW() WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    return { success: true, data: { message: 'All notifications marked as read.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getUnreadCount(userId) {
  try {
    const [rows] = await pool.query(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    return { success: true, data: { count: rows[0].count } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

module.exports = { list, create, markRead, markAllRead, getUnreadCount };
