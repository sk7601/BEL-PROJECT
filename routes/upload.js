const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const XLSX = require("xlsx");
const { v4: uuidv4 } = require("uuid");
const { db, logAudit } = require("../db/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function userCanAccessFile(user, file) {
  if (user.role === "admin") return true;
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

const uploadsDir = path.join(__dirname, "..", "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const MAX_FILE_SIZE = 100 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === ".xls" || ext === ".xlsx") {
      cb(null, true);
    } else {
      cb(new Error("Only .xls and .xlsx files are allowed."));
    }
  },
});

router.post("/", requireAuth, upload.single("file"), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded." });
    }

    const workbook = XLSX.readFile(req.file.path, { cellDates: true });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });

    if (rows.length === 0) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Excel file contains no data." });
    }

    const columns = Object.keys(rows[0]);
    const userId = req.session.user.id;

    const insertFile = db.prepare(`
      INSERT INTO excel_files (filename, original_name, file_size, uploaded_by, row_count, columns_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = insertFile.run(
      req.file.filename,
      req.file.originalname,
      req.file.size,
      userId,
      rows.length,
      JSON.stringify(columns),
    );

    const fileId = result.lastInsertRowid;
    const insertRow = db.prepare(
      "INSERT INTO excel_rows (file_id, row_index, data_json) VALUES (?, ?, ?)",
    );

    const insertMany = db.transaction((dataRows) => {
      dataRows.forEach((row, idx) => {
        insertRow.run(fileId, idx, JSON.stringify(row));
      });
    });
    insertMany(rows);

    logAudit(
      userId,
      "FILE_UPLOAD",
      `Uploaded ${req.file.originalname} (${rows.length} rows)`,
      req.ip,
    );

    res.json({
      success: true,
      file: {
        id: fileId,
        originalName: req.file.originalname,
        rowCount: rows.length,
        columns,
        size: req.file.size,
      },
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: err.message || "Upload failed." });
  }
});

router.get("/", requireAuth, (req, res) => {
  const user = req.session.user;
  let files;

  if (user.role === "admin") {
    files = db
      .prepare(
        `SELECT f.*, u.user_id as uploader_id, u.name as uploader_name
         FROM excel_files f JOIN users u ON f.uploaded_by = u.id
         ORDER BY f.created_at DESC`,
      )
      .all();
  } else if (user.departmentId) {
    files = db
      .prepare(
        `SELECT f.*, u.user_id as uploader_id, u.name as uploader_name
         FROM excel_files f JOIN users u ON f.uploaded_by = u.id
         WHERE u.department_id = ?
         ORDER BY f.created_at DESC`,
      )
      .all(user.departmentId);
  } else {
    files = db
      .prepare(
        `SELECT f.*, u.user_id as uploader_id, u.name as uploader_name
         FROM excel_files f JOIN users u ON f.uploaded_by = u.id
         WHERE f.uploaded_by = ?
         ORDER BY f.created_at DESC`,
      )
      .all(user.id);
  }

  res.json({
    files: files.map((f) => ({
      id: f.id,
      originalName: f.original_name,
      rowCount: f.row_count,
      columns: JSON.parse(f.columns_json || "[]"),
      size: f.file_size,
      uploadedBy: f.uploader_name,
      createdAt: f.created_at,
    })),
  });
});

router.get("/:id/data", requireAuth, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(500, Math.max(10, parseInt(req.query.limit, 10) || 50));
  const search = (req.query.search || "").trim().toLowerCase();
  const sortCol = req.query.sortCol || "";
  const sortDir = req.query.sortDir === "desc" ? "desc" : "asc";
  const offset = (page - 1) * limit;

  const file = db.prepare("SELECT * FROM excel_files WHERE id = ?").get(fileId);
  if (!file) return res.status(404).json({ error: "File not found." });

  if (!userCanAccessFile(req.session.user, file)) {
    return res.status(403).json({ error: "Access denied." });
  }

  let rows = db
    .prepare(
      "SELECT row_index, data_json FROM excel_rows WHERE file_id = ? ORDER BY row_index",
    )
    .all(fileId)
    .map((r) => ({ ...JSON.parse(r.data_json), _rowIndex: r.row_index }));

  if (search) {
    rows = rows.filter((row) =>
      Object.values(row).some((v) =>
        String(v).toLowerCase().includes(search),
      ),
    );
  }

  if (sortCol) {
    rows.sort((a, b) => {
      const av = a[sortCol] ?? "";
      const bv = b[sortCol] ?? "";
      const an = parseFloat(av);
      const bn = parseFloat(bv);
      let cmp;
      if (!isNaN(an) && !isNaN(bn)) cmp = an - bn;
      else cmp = String(av).localeCompare(String(bv));
      return sortDir === "desc" ? -cmp : cmp;
    });
  }

  const total = rows.length;
  const paged = rows.slice(offset, offset + limit);
  const columns = JSON.parse(file.columns_json || "[]");

  res.json({
    columns,
    rows: paged,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

router.get("/:id/all", requireAuth, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const file = db.prepare("SELECT * FROM excel_files WHERE id = ?").get(fileId);
  if (!file) return res.status(404).json({ error: "File not found." });

  if (!userCanAccessFile(req.session.user, file)) {
    return res.status(403).json({ error: "Access denied." });
  }

  const rows = db
    .prepare(
      "SELECT data_json FROM excel_rows WHERE file_id = ? ORDER BY row_index LIMIT 10000",
    )
    .all(fileId)
    .map((r) => JSON.parse(r.data_json));

  res.json({
    columns: JSON.parse(file.columns_json || "[]"),
    rows,
    totalRows: file.row_count,
  });
});

router.delete("/:id", requireAuth, (req, res) => {
  const fileId = parseInt(req.params.id, 10);
  const file = db.prepare("SELECT * FROM excel_files WHERE id = ?").get(fileId);
  if (!file) return res.status(404).json({ error: "File not found." });

  if (!userCanAccessFile(req.session.user, file)) {
    return res.status(403).json({ error: "Access denied." });
  }

  const filePath = path.join(uploadsDir, file.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

  db.prepare("DELETE FROM excel_rows WHERE file_id = ?").run(fileId);
  db.prepare("DELETE FROM excel_files WHERE id = ?").run(fileId);

  logAudit(req.session.user.id, "FILE_DELETE", `Deleted file ${file.original_name}`, req.ip);
  res.json({ success: true });
});

module.exports = router;
