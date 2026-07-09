const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const pool = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

const uploadsDir = path.join(__dirname, "..", "uploads", "documents");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomBytes(16).toString("hex")}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = (process.env.ALLOWED_UPLOAD_TYPES || "pdf,doc,docx,xls,xlsx,png,jpg,jpeg,dwg,zip").split(",");
    const ext = path.extname(file.originalname).toLowerCase().replace(".", "");
    if (allowed.includes(ext)) cb(null, true);
    else cb(new Error("File type not allowed."));
  },
});

router.use(requireAuth);

router.get("/", wrap(async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.per_page, 10) || 20));
    const offset = (page - 1) * perPage;
    const search = (req.query.search || "").trim();
    const entityType = (req.query.entity_type || "").trim();
    const entityId = req.query.entity_id ? parseInt(req.query.entity_id, 10) : null;

    const conditions = ["d.deleted_at IS NULL", "d.is_current = 1"];
    const params = [];

    if (search) {
      conditions.push("(d.title LIKE ? OR d.document_number LIKE ? OR d.description LIKE ?)");
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    if (entityType) { conditions.push("d.entity_type = ?"); params.push(entityType); }
    if (entityId) { conditions.push("d.entity_id = ?"); params.push(entityId); }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM documents d ${where}`, params);
    const total = countRows[0].total;

    const [rows] = await pool.execute(
      `SELECT d.*, CONCAT(u.first_name, ' ', u.last_name) AS uploaded_by_name
       FROM documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       ${where}
       ORDER BY d.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, perPage, offset]
    );

    res.json({
      success: true,
      data: rows,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    });
  } catch (err) {
    console.error("Documents list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load documents." } });
  }
}));

router.post("/", requireAuth, upload.single("file"), wrap(async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, error: { message: "No file uploaded." } });

    const { document_number, title, description, entity_type, entity_id, inc_id, project_id } = req.body;

    const fileHash = crypto.createHash("sha256").update(fs.readFileSync(req.file.path)).digest("hex");

    const [result] = await pool.execute(
      `INSERT INTO documents (document_number, title, description, file_name, file_path, file_size, mime_type, file_hash, entity_type, entity_id, inc_id, project_id, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        document_number || null,
        title || req.file.originalname,
        description || null,
        req.file.originalname,
        req.file.path,
        req.file.size,
        req.file.mimetype || null,
        fileHash,
        entity_type || null,
        entity_id || null,
        inc_id ? parseInt(inc_id, 10) : null,
        project_id ? parseInt(project_id, 10) : null,
        req.session.user.id,
      ]
    );

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'CREATE', 'document', 'document', ?, ?, ?)", [req.session.user.id, result.insertId, `Uploaded document ${req.file.originalname}`, req.ip]);

    const [created] = await pool.execute("SELECT * FROM documents WHERE id = ?", [result.insertId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("Document upload error:", err);
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ success: false, error: { message: "Failed to upload document." } });
  }
}));

router.get("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT d.*, CONCAT(u.first_name, ' ', u.last_name) AS uploaded_by_name
       FROM documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.id = ? AND d.deleted_at IS NULL`,
      [id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { message: "Document not found." } });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error("Document detail error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load document." } });
  }
}));

router.delete("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [existing] = await pool.execute("SELECT id, file_path, title FROM documents WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "Document not found." } });

    await pool.execute("UPDATE documents SET deleted_at = NOW() WHERE id = ?", [id]);
    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'DELETE', 'document', 'document', ?, ?, ?)", [req.session.user.id, id, `Deleted document ${existing[0].title}`, req.ip]);

    res.json({ success: true, data: { message: "Document deleted." } });
  } catch (err) {
    console.error("Document delete error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to delete document." } });
  }
}));

router.get("/:id/download", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute("SELECT id, file_path, file_name, original_name FROM documents WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!rows[0]) return res.status(404).json({ success: false, error: { message: "Document not found." } });

    const doc = rows[0];
    if (!doc.file_path || !fs.existsSync(doc.file_path)) {
      return res.status(404).json({ success: false, error: { message: "File not found on disk." } });
    }

    res.download(doc.file_path, doc.file_name);
  } catch (err) {
    console.error("Document download error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to download document." } });
  }
}));

module.exports = router;
