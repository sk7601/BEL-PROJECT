const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const LoginHistory = {
  async record(userId, employeeId, status, failureReason = null, ipAddress = null, userAgent = null) {
    return db.insert('login_history', {
      user_id: userId,
      employee_id: employeeId,
      status: status,
      failure_reason: failureReason,
      ip_address: ipAddress,
      user_agent: userAgent,
    });
  },

  async countRecentFailures(ip, minutes = 15) {
    const since = new Date(Date.now() - minutes * 60 * 1000);
    const sql = `
      SELECT COUNT(*) AS count
      FROM login_history
      WHERE ip_address = ? AND status = 'failed' AND created_at >= ?
    `;
    const row = await db.fetchOne(sql, [ip, since]);
    return row ? row.count : 0;
  },

  async getForUser(userId, limit = 20) {
    const sql = `
      SELECT * FROM login_history
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `;
    return db.fetchAll(sql, [userId, limit]);
  },
};

module.exports = LoginHistory;
