const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Notification = {
  async getForUser(userId, limit = 50) {
    const sql = `
      SELECT n.*, u.name AS actor_name
      FROM notifications n
      LEFT JOIN users u ON n.actor_id = u.id
      WHERE n.user_id = ?
      ORDER BY n.created_at DESC
      LIMIT ?
    `;
    return db.fetchAll(sql, [userId, limit]);
  },

  async create(data) {
    return db.insert('notifications', data);
  },

  async markRead(id) {
    return db.update('notifications', { read_at: new Date() }, 'id = ?', [id]);
  },

  async markAllRead(userId) {
    const sql = `UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL`;
    return db.query(sql, [userId]);
  },

  async getUnreadCount(userId) {
    const sql = `SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL`;
    const row = await db.fetchOne(sql, [userId]);
    return row ? row.count : 0;
  },
};

module.exports = Notification;
