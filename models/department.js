const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const Department = {
  async find(id) {
    const sql = `SELECT * FROM departments WHERE id = ?`;
    return db.fetchOne(sql, [id]);
  },

  async list() {
    const sql = `SELECT * FROM departments ORDER BY name ASC`;
    return db.fetchAll(sql);
  },

  async create(data) {
    return db.insert('departments', data);
  },
};

module.exports = Department;
