class DB {
  constructor(pool) {
    this.pool = pool;
  }

  async query(sql, params = []) {
    try {
      const [rows] = await this.pool.execute(sql, params);
      return rows;
    } catch (err) {
      throw err;
    }
  }

  async fetchOne(sql, params = []) {
    try {
      const [rows] = await this.pool.execute(sql, params);
      return rows.length > 0 ? rows[0] : null;
    } catch (err) {
      throw err;
    }
  }

  async fetchAll(sql, params = []) {
    try {
      const [rows] = await this.pool.execute(sql, params);
      return rows;
    } catch (err) {
      throw err;
    }
  }

  async insert(table, data) {
    const keys = Object.keys(data);
    const values = Object.values(data);
    const placeholders = keys.map(() => '?').join(', ');
    const columns = keys.map((k) => `\`${k}\``).join(', ');
    const sql = `INSERT INTO \`${table}\` (${columns}) VALUES (${placeholders})`;
    try {
      const [result] = await this.pool.execute(sql, values);
      return result.insertId;
    } catch (err) {
      throw err;
    }
  }

  async update(table, data, where, whereParams = []) {
    const setClauses = Object.keys(data).map((k) => `\`${k}\` = ?`).join(', ');
    const setValues = Object.values(data);
    const sql = `UPDATE \`${table}\` SET ${setClauses} WHERE ${where}`;
    try {
      const [result] = await this.pool.execute(sql, [...setValues, ...whereParams]);
      return result.affectedRows;
    } catch (err) {
      throw err;
    }
  }

  async delete(table, where, whereParams = []) {
    const sql = `DELETE FROM \`${table}\` WHERE ${where}`;
    try {
      const [result] = await this.pool.execute(sql, whereParams);
      return result.affectedRows;
    } catch (err) {
      throw err;
    }
  }
}

module.exports = DB;
