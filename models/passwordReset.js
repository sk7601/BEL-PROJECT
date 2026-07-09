const pool = require('../config/database');
const DB = require('./db');
const crypto = require('crypto');

const db = new DB(pool);

const PasswordReset = {
  async createToken(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await db.insert('password_resets', {
      user_id: userId,
      token: token,
      expires_at: expiresAt,
    });
    return token;
  },

  async findValidToken(token) {
    const sql = `
      SELECT * FROM password_resets
      WHERE token = ? AND used_at IS NULL AND expires_at > NOW()
      ORDER BY created_at DESC
      LIMIT 1
    `;
    return db.fetchOne(sql, [token]);
  },

  async markUsed(id) {
    return db.update('password_resets', { used_at: new Date() }, 'id = ?', [id]);
  },
};

module.exports = PasswordReset;
