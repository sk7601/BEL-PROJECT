const express = require("express");
const bcrypt = require("bcryptjs");
const { db, logAudit } = require("../db/database");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

function isAdmin(user) {
  return user.role === "admin";
}

function userCanAccessFile(user, file) {
  if (isAdmin(user)) return true;
  if (file.uploaded_by === user.id) return true;
  const uploader = db
    .prepare("SELECT department_id FROM users WHERE id = ?")
    .get(file.uploaded_by);
  return Boolean(
    user.departmentId &&
      uploader?.department_id &&
      uploader.department_id === user.departmentId,
  );
}

router.get("/kpis", requireAuth, (req, res) => {
  const user = req.session.user;
  const deptId = user.departmentId;

  if (isAdmin(user)) {
    const totalRecords = db.prepare("SELECT COUNT(*) as c FROM excel_rows").get().c;
    const totalFiles = db.prepare("SELECT COUNT(*) as c FROM excel_files").get().c;
    const departments = db.prepare("SELECT COUNT(*) as c FROM departments").get().c;
    const projects = db.prepare("SELECT COUNT(*) as c FROM projects").get().c;
    const pendingReviews = db
      .prepare("SELECT COUNT(*) as c FROM reviews WHERE status = 'pending'")
      .get().c;
    const completedReviews = db
      .prepare("SELECT COUNT(*) as c FROM reviews WHERE status = 'completed'")
      .get().c;
    const activeUsers = db
      .prepare("SELECT COUNT(*) as c FROM users WHERE is_active = 1")
      .get().c;
    const attendance = db
      .prepare("SELECT COUNT(*) as c FROM attendance WHERE status = 'present'")
      .get().c;

    return res.json({
      scope: "all",
      totalRecords,
      uploadedExcelFiles: totalFiles,
      departments,
      projects,
      attendance,
      pendingReviews,
      completedReviews,
      activeUsers,
    });
  }

  if (!deptId) {
    return res.json({
      scope: "department",
      departmentName: user.departmentName || "Unassigned",
      totalRecords: 0,
      uploadedExcelFiles: 0,
      departments: 0,
      projects: 0,
      attendance: 0,
      pendingReviews: 0,
      completedReviews: 0,
      activeUsers: 0,
    });
  }

  const totalRecords = db
    .prepare(
      `SELECT COUNT(*) as c FROM excel_rows er
       JOIN excel_files ef ON er.file_id = ef.id
       JOIN users u ON ef.uploaded_by = u.id
       WHERE u.department_id = ?`,
    )
    .get(deptId).c;

  const uploadedExcelFiles = db
    .prepare(
      `SELECT COUNT(*) as c FROM excel_files ef
       JOIN users u ON ef.uploaded_by = u.id
       WHERE u.department_id = ?`,
    )
    .get(deptId).c;

  const projects = db
    .prepare("SELECT COUNT(*) as c FROM projects WHERE department_id = ?")
    .get(deptId).c;

  const pendingReviews = db
    .prepare(
      "SELECT COUNT(*) as c FROM reviews WHERE status = 'pending' AND department_id = ?",
    )
    .get(deptId).c;

  const completedReviews = db
    .prepare(
      "SELECT COUNT(*) as c FROM reviews WHERE status = 'completed' AND department_id = ?",
    )
    .get(deptId).c;

  const activeUsers = db
    .prepare(
      "SELECT COUNT(*) as c FROM users WHERE is_active = 1 AND department_id = ? AND role = 'user'",
    )
    .get(deptId).c;

  const attendance = db
    .prepare(
      `SELECT COUNT(*) as c FROM attendance a
       JOIN users u ON a.user_id = u.id
       WHERE u.department_id = ? AND a.status = 'present'`,
    )
    .get(deptId).c;

  res.json({
    scope: "department",
    departmentName: user.departmentName,
    totalRecords,
    uploadedExcelFiles,
    departments: 1,
    projects,
    attendance,
    pendingReviews,
    completedReviews,
    activeUsers,
  });
});

router.get("/analytics", requireAuth, (req, res) => {
  const user = req.session.user;
  const fileId = req.query.fileId ? parseInt(req.query.fileId, 10) : null;

  let rows = [];
  let columns = [];

  if (fileId) {
    const file = db.prepare("SELECT * FROM excel_files WHERE id = ?").get(fileId);
    if (!file) return res.status(404).json({ error: "File not found." });
    if (!userCanAccessFile(user, file)) {
      return res.status(403).json({ error: "Access denied." });
    }
    columns = JSON.parse(file.columns_json || "[]");
    rows = db
      .prepare(
        "SELECT data_json FROM excel_rows WHERE file_id = ? ORDER BY row_index LIMIT 5000",
      )
      .all(fileId)
      .map((r) => JSON.parse(r.data_json));
  }

  const numericStats = computeNumericStats(rows, columns);
  const departmentAnalysis = getDepartmentAnalysis(user);
  const attendanceAnalysis = getAttendanceAnalysis(user);
  const projectAnalysis = getProjectAnalysis(user);
  const monthlyTrends = getMonthlyTrends(rows, columns);
  const employeePerformance = getEmployeePerformance(rows, columns);
  const projectProgress = getProjectProgress(user);
  const insights = generateInsights({
    user,
    rows,
    columns,
    numericStats,
    departmentAnalysis,
    attendanceAnalysis,
    projectAnalysis,
    monthlyTrends,
    employeePerformance,
  });

  res.json({
    numericStats,
    departmentAnalysis,
    attendanceAnalysis,
    projectAnalysis,
    monthlyTrends,
    employeePerformance,
    projectProgress,
    insights,
  });
});

function isNumeric(val) {
  if (val === "" || val === null || val === undefined) return false;
  return !isNaN(parseFloat(val)) && isFinite(val);
}

function computeNumericStats(rows, columns) {
  const stats = {};
  columns.forEach((col) => {
    const values = rows
      .map((r) => parseFloat(r[col]))
      .filter((v) => !isNaN(v));
    if (values.length === 0) return;

    const sorted = [...values].sort((a, b) => a - b);
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = sum / values.length;
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 !== 0
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;

    const freq = {};
    values.forEach((v) => {
      freq[v] = (freq[v] || 0) + 1;
    });
    let mode = sorted[0];
    let maxFreq = 0;
    Object.entries(freq).forEach(([k, f]) => {
      if (f > maxFreq) {
        maxFreq = f;
        mode = parseFloat(k);
      }
    });

    const variance =
      values.reduce((acc, v) => acc + Math.pow(v - avg, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);

    stats[col] = {
      total: Math.round(sum * 100) / 100,
      average: Math.round(avg * 100) / 100,
      minimum: min,
      maximum: max,
      median: Math.round(median * 100) / 100,
      mode,
      variance: Math.round(variance * 100) / 100,
      standardDeviation: Math.round(stdDev * 100) / 100,
      count: values.length,
    };
  });
  return stats;
}

function getDepartmentAnalysis(user) {
  if (isAdmin(user)) {
    return db
      .prepare(
        `SELECT d.name, COUNT(u.id) as employee_count,
                COUNT(p.id) as project_count
         FROM departments d
         LEFT JOIN users u ON u.department_id = d.id AND u.role = 'user'
         LEFT JOIN projects p ON p.department_id = d.id
         GROUP BY d.id ORDER BY employee_count DESC`,
      )
      .all();
  }

  if (!user.departmentId) return [];

  return db
    .prepare(
      `SELECT d.name, d.code,
              COUNT(DISTINCT u.id) as employee_count,
              COUNT(DISTINCT p.id) as project_count
       FROM departments d
       LEFT JOIN users u ON u.department_id = d.id AND u.is_active = 1 AND u.role = 'user'
       LEFT JOIN projects p ON p.department_id = d.id
       WHERE d.id = ?
       GROUP BY d.id`,
    )
    .all(user.departmentId);
}

function getAttendanceAnalysis(user) {
  if (isAdmin(user)) {
    return db
      .prepare(
        `SELECT u.name, u.user_id,
                SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present_days,
                SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_days,
                SUM(a.hours) as total_hours
         FROM users u LEFT JOIN attendance a ON a.user_id = u.id
         WHERE u.role = 'user'
         GROUP BY u.id`,
      )
      .all();
  }

  if (!user.departmentId) {
    return db
      .prepare(
        `SELECT date, status, hours FROM attendance WHERE user_id = ? ORDER BY date DESC`,
      )
      .all(user.id);
  }

  return db
    .prepare(
      `SELECT u.name, u.user_id,
              SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present_days,
              SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_days,
              SUM(a.hours) as total_hours
       FROM users u
       LEFT JOIN attendance a ON a.user_id = u.id
       WHERE u.department_id = ? AND u.role = 'user'
       GROUP BY u.id
       ORDER BY u.name`,
    )
    .all(user.departmentId);
}

function getProjectAnalysis(user) {
  if (isAdmin(user)) {
    return db
      .prepare(
        `SELECT p.name, p.status, p.progress, d.name as department,
                u.name as assigned_to
         FROM projects p
         LEFT JOIN departments d ON p.department_id = d.id
         LEFT JOIN users u ON p.assigned_user_id = u.id`,
      )
      .all();
  }

  if (!user.departmentId) return [];

  return db
    .prepare(
      `SELECT p.name, p.status, p.progress, u.name as assigned_to
       FROM projects p
       LEFT JOIN users u ON p.assigned_user_id = u.id
       WHERE p.department_id = ?
       ORDER BY p.progress DESC`,
    )
    .all(user.departmentId);
}

function getMonthlyTrends(rows, columns) {
  const dateCol = columns.find((c) =>
    /date|month|year|period|time/i.test(c),
  );
  const valueCol = columns.find((c) => {
    const sample = rows.slice(0, 20).map((r) => r[c]);
    return sample.filter((v) => isNumeric(v)).length > sample.length / 2;
  });

  if (!dateCol || !valueCol || rows.length === 0) {
    return [];
  }

  const grouped = {};
  rows.forEach((row) => {
    const raw = String(row[dateCol]);
    let key = raw;
    const d = new Date(raw);
    if (!isNaN(d.getTime())) {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
    if (!grouped[key]) grouped[key] = [];
    const val = parseFloat(row[valueCol]);
    if (!isNaN(val)) grouped[key].push(val);
  });

  return Object.entries(grouped)
    .map(([month, vals]) => ({
      month,
      total: Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100,
      average: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100,
      count: vals.length,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

function getEmployeePerformance(rows, columns) {
  const nameCol = columns.find((c) =>
    /name|employee|staff|person/i.test(c),
  );
  const scoreCol = columns.find((c) =>
    /score|performance|rating|marks|percent/i.test(c),
  );

  if (!nameCol || !scoreCol) return [];

  const perf = {};
  rows.forEach((row) => {
    const name = String(row[nameCol]);
    const score = parseFloat(row[scoreCol]);
    if (!name || isNaN(score)) return;
    if (!perf[name]) perf[name] = [];
    perf[name].push(score);
  });

  return Object.entries(perf)
    .map(([name, scores]) => ({
      name,
      average: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100,
      count: scores.length,
    }))
    .sort((a, b) => b.average - a.average)
    .slice(0, 10);
}

function getProjectProgress(user) {
  if (isAdmin(user)) {
    return db
      .prepare("SELECT name, progress, status FROM projects ORDER BY progress DESC")
      .all();
  }

  if (!user.departmentId) return [];

  return db
    .prepare(
      `SELECT name, progress, status FROM projects
       WHERE department_id = ? ORDER BY progress DESC`,
    )
    .all(user.departmentId);
}

function generateInsights(ctx) {
  const insights = [];
  const isUserScope = ctx.user?.role !== "admin";

  if (ctx.departmentAnalysis.length > 0) {
    const dept = ctx.departmentAnalysis[0];
    if (isUserScope) {
      insights.push({
        type: "info",
        title: "Your Department",
        text: `${dept.name} has ${dept.employee_count || 0} colleague(s) and ${dept.project_count || 0} active project(s).`,
      });
    } else {
      const top = [...ctx.departmentAnalysis].sort(
        (a, b) =>
          (b.project_count || b.employee_count || 0) -
          (a.project_count || a.employee_count || 0),
      )[0];
      if (top) {
        insights.push({
          type: "success",
          title: "Highest Performing Department",
          text: `${top.name} leads with ${top.project_count || top.employee_count || 0} active initiatives.`,
        });
      }
    }
  }

  if (ctx.attendanceAnalysis.length > 0) {
    const withAbsent = ctx.attendanceAnalysis.filter((a) => a.absent_days > 0);
    if (withAbsent.length > 0) {
      const lowest = withAbsent.sort((a, b) => b.absent_days - a.absent_days)[0];
      insights.push({
        type: "warning",
        title: isUserScope ? "Department Attendance Alert" : "Lowest Attendance",
        text: `${lowest.name || "Employee"} has ${lowest.absent_days || 0} absent day(s) recorded.`,
      });
    }
  }

  if (ctx.projectAnalysis.length > 0) {
    const active = ctx.projectAnalysis.filter((p) => p.status === "active");
    const mostActive = active.sort((a, b) => b.progress - a.progress)[0];
    if (mostActive) {
      insights.push({
        type: "info",
        title: isUserScope ? "Top Department Project" : "Most Active Project",
        text: `"${mostActive.name}" is at ${mostActive.progress}% completion.`,
      });
    }
  }

  if (ctx.monthlyTrends.length >= 2) {
    const last = ctx.monthlyTrends[ctx.monthlyTrends.length - 1];
    const prev = ctx.monthlyTrends[ctx.monthlyTrends.length - 2];
    const change = last.total - prev.total;
    insights.push({
      type: change >= 0 ? "success" : "warning",
      title: "Performance Trend",
      text: `Monthly total ${change >= 0 ? "increased" : "decreased"} by ${Math.abs(Math.round(change * 100) / 100)} compared to previous period.`,
    });
  }

  Object.entries(ctx.numericStats).forEach(([col, stat]) => {
    const values = [];
    if (stat.standardDeviation > 0 && stat.count > 3) {
      const threshold = stat.average + 2 * stat.standardDeviation;
      insights.push({
        type: "warning",
        title: "Outlier Detection",
        text: `Column "${col}" shows high variance (σ=${stat.standardDeviation}). Values above ${Math.round(threshold * 100) / 100} may be outliers.`,
      });
    }
  });

  if (ctx.employeePerformance.length > 0) {
    const top = ctx.employeePerformance[0];
    insights.push({
      type: "success",
      title: "Top Performer",
      text: `${top.name} leads with an average score of ${top.average}.`,
    });
  }

  insights.push({
    type: "info",
    title: "Recommendation",
    text: "Review pending items weekly and upload consolidated Excel reports for accurate trend analysis.",
  });

  return insights.slice(0, 8);
}

router.get("/users", requireAdmin, (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.user_id, u.name, u.role, u.is_active, d.name as department
       FROM users u LEFT JOIN departments d ON u.department_id = d.id
       ORDER BY u.created_at DESC`,
    )
    .all();
  res.json({ users });
});

router.post("/users", requireAdmin, (req, res) => {
  const { userId, password, name, role, departmentId } = req.body;
  if (!userId || !password || !name) {
    return res.status(400).json({ error: "User ID, password, and name are required." });
  }
  const hash = bcrypt.hashSync(password, 10);
  try {
    db.prepare(
      "INSERT INTO users (user_id, password_hash, role, name, department_id) VALUES (?, ?, ?, ?, ?)",
    ).run(userId, hash, role || "user", name, departmentId || null);
    logAudit(req.session.user.id, "USER_CREATE", `Created user ${userId}`, req.ip);
    res.json({ success: true });
  } catch {
    res.status(400).json({ error: "User ID already exists." });
  }
});

router.get("/departments", requireAdmin, (_req, res) => {
  const departments = db.prepare("SELECT * FROM departments ORDER BY name").all();
  res.json({ departments });
});

router.post("/departments", requireAdmin, (req, res) => {
  const { name, code } = req.body;
  if (!name) return res.status(400).json({ error: "Department name is required." });
  try {
    db.prepare("INSERT INTO departments (name, code) VALUES (?, ?)").run(name, code || null);
    logAudit(req.session.user.id, "DEPT_CREATE", `Created department ${name}`, req.ip);
    res.json({ success: true });
  } catch {
    res.status(400).json({ error: "Department already exists." });
  }
});

router.get("/audit-logs", requireAdmin, (_req, res) => {
  const logs = db
    .prepare(
      `SELECT a.*, u.user_id, u.name as user_name
       FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id
       ORDER BY a.created_at DESC LIMIT 100`,
    )
    .all();
  res.json({ logs });
});

router.get("/system-stats", requireAdmin, (_req, res) => {
  res.json({
    totalUsers: db.prepare("SELECT COUNT(*) as c FROM users").get().c,
    activeUsers: db.prepare("SELECT COUNT(*) as c FROM users WHERE is_active = 1").get().c,
    totalFiles: db.prepare("SELECT COUNT(*) as c FROM excel_files").get().c,
    totalRecords: db.prepare("SELECT COUNT(*) as c FROM excel_rows").get().c,
    totalDepartments: db.prepare("SELECT COUNT(*) as c FROM departments").get().c,
    totalProjects: db.prepare("SELECT COUNT(*) as c FROM projects").get().c,
    storageUsed: db.prepare("SELECT COALESCE(SUM(file_size), 0) as s FROM excel_files").get().s,
  });
});

module.exports = router;
