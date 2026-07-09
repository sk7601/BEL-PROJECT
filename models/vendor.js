const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Vendor = {
  async find(id) {
    const sql = `SELECT * FROM vendors WHERE id = ?`;
    return db.fetchOne(sql, [id]);
  },

  async listForSelect() {
    const sql = `SELECT id, name, vendor_code FROM vendors WHERE deleted_at IS NULL ORDER BY name ASC`;
    return db.fetchAll(sql);
  },

  async getCageCodes(vendorId) {
    const sql = `
      SELECT vc.*, c.cage_code, c.name AS cage_name
      FROM vendor_cage_codes vc
      JOIN cage_codes c ON vc.cage_code_id = c.id
      WHERE vc.vendor_id = ?
    `;
    return db.fetchAll(sql, [vendorId]);
  },
};

module.exports = Vendor;
