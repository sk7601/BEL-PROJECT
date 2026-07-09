const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const path = require("path");
const fs = require("fs");

const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, "bel.db");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'admin')),
      name TEXT NOT NULL,
      department_id INTEGER,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      code TEXT UNIQUE,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      department_id INTEGER,
      status TEXT DEFAULT 'active',
      progress REAL DEFAULT 0,
      assigned_user_id INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (department_id) REFERENCES departments(id),
      FOREIGN KEY (assigned_user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS excel_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_by INTEGER NOT NULL,
      row_count INTEGER DEFAULT 0,
      columns_json TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (uploaded_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS excel_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id INTEGER NOT NULL,
      row_index INTEGER NOT NULL,
      data_json TEXT NOT NULL,
      FOREIGN KEY (file_id) REFERENCES excel_files(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_excel_rows_file ON excel_rows(file_id, row_index);

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      hours REAL DEFAULT 8,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'completed')),
      assigned_to INTEGER,
      department_id INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (assigned_to) REFERENCES users(id),
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      details TEXT,
      ip_address TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  seedDatabase();
}

function seedDatabase() {
  const userCount = db.prepare("SELECT COUNT(*) as c FROM users").get().c;
  if (userCount > 0) return;

  const departments = [
    { name: "Electronics Division", code: "ED" },
    { name: "Radar Systems", code: "RS" },
    { name: "Communication Systems", code: "CS" },
    { name: "Software Engineering", code: "SE" },
    { name: "Quality Assurance", code: "QA" },
  ];

  const insertDept = db.prepare(
    "INSERT INTO departments (name, code) VALUES (?, ?)",
  );
  departments.forEach((d) => insertDept.run(d.name, d.code));

  const adminHash = bcrypt.hashSync("admin123", 10);
  const userHash = bcrypt.hashSync("user123", 10);

  db.prepare(
    "INSERT INTO users (user_id, password_hash, role, name, department_id) VALUES (?, ?, ?, ?, ?)",
  ).run("admin", adminHash, "admin", "System Administrator", 1);

  db.prepare(
    "INSERT INTO users (user_id, password_hash, role, name, department_id) VALUES (?, ?, ?, ?, ?)",
  ).run("user", userHash, "user", "BEL Employee", 2);

  db.prepare(
    "INSERT INTO users (user_id, password_hash, role, name, department_id) VALUES (?, ?, ?, ?, ?)",
  ).run("BEL10245", userHash, "user", "Rajesh Kumar", 3);

  const projects = [
    { name: "Codification Phase II", dept: 1, progress: 75, user: 2 },
    { name: "Annual Report Analytics", dept: 4, progress: 45, user: 2 },
    { name: "Radar Calibration Module", dept: 2, progress: 90, user: 3 },
    { name: "Network Security Upgrade", dept: 3, progress: 30, user: 3 },
  ];
  const insertProj = db.prepare(
    "INSERT INTO projects (name, department_id, progress, assigned_user_id) VALUES (?, ?, ?, ?)",
  );
  projects.forEach((p) => insertProj.run(p.name, p.dept, p.progress, p.user));

  const reviews = [
    { title: "Q1 Performance Review", status: "pending", user: 2, dept: 2 },
    { title: "Project Milestone Audit", status: "pending", user: 3, dept: 1 },
    { title: "Annual Compliance Check", status: "completed", user: 2, dept: 4 },
    { title: "Security Assessment", status: "completed", user: 3, dept: 3 },
  ];
  const insertReview = db.prepare(
    "INSERT INTO reviews (title, status, assigned_to, department_id) VALUES (?, ?, ?, ?)",
  );
  reviews.forEach((r) =>
    insertReview.run(r.title, r.status, r.user, r.dept),
  );

  const attendanceData = [
    { user: 2, date: "2026-06-01", status: "present", hours: 8 },
    { user: 2, date: "2026-06-02", status: "present", hours: 8 },
    { user: 2, date: "2026-06-03", status: "absent", hours: 0 },
    { user: 3, date: "2026-06-01", status: "present", hours: 8 },
    { user: 3, date: "2026-06-02", status: "half-day", hours: 4 },
    { user: 3, date: "2026-06-03", status: "present", hours: 8 },
  ];
  const insertAtt = db.prepare(
    "INSERT INTO attendance (user_id, date, status, hours) VALUES (?, ?, ?, ?)",
  );
  attendanceData.forEach((a) =>
    insertAtt.run(a.user, a.date, a.status, a.hours),
  );
}

function logAudit(userId, action, details, ip) {
  db.prepare(
    "INSERT INTO audit_logs (user_id, action, details, ip_address) VALUES (?, ?, ?, ?)",
  ).run(userId, action, details, ip || null);
}

initDatabase();

module.exports = { db, logAudit };
