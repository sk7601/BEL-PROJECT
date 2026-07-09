const pool = require('../config/database');
const DB = require('./db');

const db = new DB(pool);

const CodificationMaster = {
  async listFsc() {
    const sql = `SELECT * FROM fsc_master ORDER BY fsc_code ASC`;
    return db.fetchAll(sql);
  },

  async listClql() {
    const sql = `SELECT * FROM clql_master ORDER BY clql_code ASC`;
    return db.fetchAll(sql);
  },

  async listMrc() {
    const sql = `SELECT * FROM mrc_master ORDER BY mrc_code ASC`;
    return db.fetchAll(sql);
  },

  async listNsn() {
    const sql = `SELECT * FROM nsn_master ORDER BY nsn ASC`;
    return db.fetchAll(sql);
  },
};

module.exports = CodificationMaster;
