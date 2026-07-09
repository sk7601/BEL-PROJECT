const express = require("express");
const pool = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.use(requireAuth);

router.get("/", wrap(async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.per_page, 10) || 25));
    const offset = (page - 1) * perPage;
    const search = (req.query.search || "").trim();
    const status = (req.query.status || "").trim();
    const fscId = req.query.fsc_id ? parseInt(req.query.fsc_id, 10) : null;
    const sort = ["inc_number", "revision", "description", "status", "bel_part_number", "sap_code", "created_at", "updated_at"].includes(req.query.sort) ? req.query.sort : "updated_at";
    const dir = req.query.dir === "asc" ? "ASC" : "DESC";

    const conditions = ["i.deleted_at IS NULL"];
    const params = [];

    if (search) {
      conditions.push("(i.inc_number LIKE ? OR i.description LIKE ? OR i.bel_part_number LIKE ? OR i.sap_code LIKE ? OR i.keywords LIKE ?)");
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }
    if (status) {
      conditions.push("i.status = ?");
      params.push(status);
    }
    if (fscId) {
      conditions.push("i.fsc_id = ?");
      params.push(fscId);
    }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM inc_master i ${where}`, params);
    const total = countRows[0].total;

    const sql = `
      SELECT i.*,
        f.fsc_code, c.clql_code, v.vendor_name,
        dr.drawing_number,
        u1.name AS created_by_name
      FROM inc_master i
      LEFT JOIN fsc_master f ON i.fsc_id = f.id
      LEFT JOIN clql_master c ON i.clql_id = c.id
      LEFT JOIN vendors v ON i.vendor_id = v.id
      LEFT JOIN drawings dr ON i.drawing_id = dr.id
      LEFT JOIN users u1 ON i.created_by = u1.id
      ${where}
      ORDER BY i.${sort} ${dir}
      LIMIT ? OFFSET ?
    `;

    const [rows] = await pool.execute(sql, [...params, perPage, offset]);

    res.json({
      success: true,
      data: rows,
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    });
  } catch (err) {
    console.error("INC list error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load INC records." } });
  }
}));

router.post("/", wrap(async (req, res) => {
  try {
    const {
      inc_number, revision, description, fsc_id, clql_id, nsn_id,
      drawing_id, vendor_id, cage_code_id, bel_part_number, sap_code,
      keywords, status, notes, mrc1_id, mrc1, mrc2_id, mrc2,
    } = req.body;

    if (!inc_number || !description) {
      return res.status(400).json({ success: false, error: { message: "INC number and description are required.", details: { inc_number: !inc_number ? "Required" : null, description: !description ? "Required" : null } } });
    }

    const rev = revision || "A";

    const [existing] = await pool.execute("SELECT id FROM inc_master WHERE inc_number = ? AND revision = ? AND deleted_at IS NULL", [inc_number, rev]);
    if (existing.length > 0) {
      return res.status(400).json({ success: false, error: { message: "An INC with this number and revision already exists." } });
    }

    const [result] = await pool.execute(
      `INSERT INTO inc_master (inc_number, revision, description, status, fsc_id, clql_id, nsn_id, drawing_id, vendor_id, cage_code_id, bel_part_number, sap_code, keywords, notes, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [inc_number, rev, description, status || "draft", fsc_id || null, clql_id || null, nsn_id || null, drawing_id || null, vendor_id || null, cage_code_id || null, bel_part_number || null, sap_code || null, keywords || null, notes || null, req.session.user.id, req.session.user.id]
    );

    const incId = result.insertId;

    if (mrc1_id && mrc1) {
      await pool.execute("INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES (?, ?, ?, 1)", [incId, mrc1_id, mrc1]);
    }
    if (mrc2_id && mrc2) {
      await pool.execute("INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES (?, ?, ?, 2)", [incId, mrc2_id, mrc2]);
    }

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'CREATE', 'inc', 'inc_master', ?, ?, ?)", [req.session.user.id, incId, `Created INC #${inc_number}`, req.ip]);

    const [created] = await pool.execute("SELECT * FROM inc_master WHERE id = ?", [incId]);

    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("INC create error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create INC record." } });
  }
}));

router.get("/masters", wrap(async (req, res) => {
  try {
    const [fsc] = await pool.execute("SELECT id, fsc_code AS code, fsc_code, description FROM fsc_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY fsc_code");
    const [clql] = await pool.execute("SELECT id, clql_code AS code, clql_code, description FROM clql_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY clql_code");
    const [mrc] = await pool.execute("SELECT id, mrc_code, mrc_name, description FROM mrc_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY mrc_code");
    const [nsn] = await pool.execute("SELECT id, nsn_number, description FROM nsn_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY nsn_number");
    const [drawings] = await pool.execute("SELECT id, drawing_number, title, revision FROM drawings WHERE is_active = 1 AND deleted_at IS NULL ORDER BY drawing_number");
    const [vendors] = await pool.execute("SELECT id, vendor_code, vendor_name FROM vendors WHERE is_active = 1 AND deleted_at IS NULL ORDER BY vendor_name");
    const [mrcParams] = await pool.execute("SELECT id, mrc_code, mrc_name, description FROM mrc_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY mrc_code");

    res.json({
      success: true,
      data: {
        fsc,
        clql,
        mrc: mrcParams,
        nsn,
        drawings,
        vendors,
      },
    });
  } catch (err) {
    console.error("INC masters error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load master data." } });
  }
}));

router.get("/cage-codes", wrap(async (req, res) => {
  try {
    const vendorId = req.query.vendor_id ? parseInt(req.query.vendor_id, 10) : null;
    let sql = "SELECT id, cage_code, company_name, country FROM cage_codes WHERE is_active = 1 AND deleted_at IS NULL";
    const params = [];
    if (vendorId) {
      sql += " AND vendor_id = ?";
      params.push(vendorId);
    }
    sql += " ORDER BY cage_code";
    const [rows] = await pool.execute(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("Cage codes error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load CAGE codes." } });
  }
}));

router.get("/stats", wrap(async (req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft,
        SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted,
        SUM(CASE WHEN status = 'engineer_review' THEN 1 ELSE 0 END) AS engineer_review,
        SUM(CASE WHEN status = 'pending_approval' THEN 1 ELSE 0 END) AS pending_approval,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
        SUM(CASE WHEN status = 'obsolete' THEN 1 ELSE 0 END) AS obsolete
      FROM inc_master WHERE deleted_at IS NULL
    `);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error("INC stats error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load INC statistics." } });
  }
}));

router.get("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid INC ID." } });

    const [rows] = await pool.execute(
      `SELECT i.*,
        f.id AS fsc_id_val, f.fsc_code, f.description AS fsc_description,
        c.id AS clql_id_val, c.clql_code, c.description AS clql_description,
        n.id AS nsn_id_val, n.nsn_number, n.description AS nsn_description,
        dr.id AS drawing_id_val, dr.drawing_number, dr.title AS drawing_title,
        v.id AS vendor_id_val, v.vendor_name,
        cc.id AS cage_code_id_val, cc.cage_code, cc.company_name AS cage_company_name,
        u1.name AS created_by_name, u2.name AS updated_by_name, u3.name AS approved_by_name
      FROM inc_master i
      LEFT JOIN fsc_master f ON i.fsc_id = f.id
      LEFT JOIN clql_master c ON i.clql_id = c.id
      LEFT JOIN nsn_master n ON i.nsn_id = n.id
      LEFT JOIN drawings dr ON i.drawing_id = dr.id
      LEFT JOIN vendors v ON i.vendor_id = v.id
      LEFT JOIN cage_codes cc ON i.cage_code_id = cc.id
      LEFT JOIN users u1 ON i.created_by = u1.id
      LEFT JOIN users u2 ON i.updated_by = u2.id
      LEFT JOIN users u3 ON i.approved_by = u3.id
      WHERE i.id = ? AND i.deleted_at IS NULL`,
      [id]
    );

    if (!rows[0]) return res.status(404).json({ success: false, error: { message: "INC record not found." } });

    const inc = rows[0];

    const [mrcValues] = await pool.execute(
      `SELECT mv.*, mm.mrc_code, mm.mrc_name, mm.description AS mrc_description
       FROM mrc_values mv
       LEFT JOIN mrc_master mm ON mv.mrc_id = mm.id
       WHERE mv.inc_id = ? ORDER BY mv.mrc_slot`,
      [id]
    );

    const mrc1 = mrcValues.find((m) => m.mrc_slot === 1) || null;
    const mrc2 = mrcValues.find((m) => m.mrc_slot === 2) || null;

    res.json({
      success: true,
      data: {
        ...inc,
        fsc: inc.fsc_id_val ? { id: inc.fsc_id_val, fsc_code: inc.fsc_code, description: inc.fsc_description } : null,
        clql: inc.clql_id_val ? { id: inc.clql_id_val, clql_code: inc.clql_code, description: inc.clql_description } : null,
        nsn: inc.nsn_id_val ? { id: inc.nsn_id_val, nsn_number: inc.nsn_number, description: inc.nsn_description } : null,
        drawing: inc.drawing_id_val ? { id: inc.drawing_id_val, drawing_number: inc.drawing_number, title: inc.drawing_title } : null,
        vendor: inc.vendor_id_val ? { id: inc.vendor_id_val, vendor_name: inc.vendor_name, cage_code_id: inc.cage_code_id_val, cage_code: inc.cage_code } : null,
        mrc1: mrc1 ? { id: mrc1.mrc_id, mrc_code: mrc1.mrc_code, mrc_name: mrc1.mrc_name, value: mrc1.mrc_value } : null,
        mrc2: mrc2 ? { id: mrc2.mrc_id, mrc_code: mrc2.mrc_code, mrc_name: mrc2.mrc_name, value: mrc2.mrc_value } : null,
      },
    });
  } catch (err) {
    console.error("INC detail error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load INC details." } });
  }
}));

router.put("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid INC ID." } });

    const [existing] = await pool.execute("SELECT * FROM inc_master WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "INC record not found." } });

    const inc = existing[0];
    if (inc.status !== "draft" && inc.status !== "rejected" && inc.status !== "obsolete") {
      return res.status(400).json({ success: false, error: { message: "Only draft, rejected, or obsolete INC records can be edited." } });
    }

    const {
      inc_number, revision, description, fsc_id, clql_id, nsn_id,
      drawing_id, vendor_id, cage_code_id, bel_part_number, sap_code,
      keywords, notes, status, mrc1_id, mrc1, mrc2_id, mrc2,
    } = req.body;

    await pool.execute(
      `UPDATE inc_master SET
        description = COALESCE(?, description),
        fsc_id = ?, clql_id = ?, nsn_id = ?, drawing_id = ?, vendor_id = ?, cage_code_id = ?,
        bel_part_number = COALESCE(?, bel_part_number),
        sap_code = COALESCE(?, sap_code),
        keywords = COALESCE(?, keywords),
        notes = COALESCE(?, notes),
        status = COALESCE(?, status),
        updated_by = ?, updated_at = NOW()
       WHERE id = ?`,
      [description || null, fsc_id || null, clql_id || null, nsn_id || null, drawing_id || null, vendor_id || null, cage_code_id || null, bel_part_number || null, sap_code || null, keywords || null, notes || null, status || null, req.session.user.id, id]
    );

    if (mrc1_id !== undefined && mrc1 !== undefined) {
      await pool.execute("DELETE FROM mrc_values WHERE inc_id = ? AND mrc_slot = 1", [id]);
      if (mrc1_id && mrc1) {
        await pool.execute("INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES (?, ?, ?, 1)", [id, mrc1_id, mrc1]);
      }
    }
    if (mrc2_id !== undefined && mrc2 !== undefined) {
      await pool.execute("DELETE FROM mrc_values WHERE inc_id = ? AND mrc_slot = 2", [id]);
      if (mrc2_id && mrc2) {
        await pool.execute("INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES (?, ?, ?, 2)", [id, mrc2_id, mrc2]);
      }
    }

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'UPDATE', 'inc', 'inc_master', ?, ?, ?)", [req.session.user.id, id, `Updated INC #${inc.inc_number}`, req.ip]);

    const [updated] = await pool.execute("SELECT * FROM inc_master WHERE id = ?", [id]);
    res.json({ success: true, data: updated[0] });
  } catch (err) {
    console.error("INC update error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to update INC record." } });
  }
}));

router.delete("/:id", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid INC ID." } });

    const [existing] = await pool.execute("SELECT id, inc_number, status FROM inc_master WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing[0]) return res.status(404).json({ success: false, error: { message: "INC record not found." } });

    if (existing[0].status === "approved") {
      return res.status(400).json({ success: false, error: { message: "Approved INC records cannot be deleted." } });
    }

    await pool.execute("UPDATE inc_master SET deleted_at = NOW() WHERE id = ?", [id]);
    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'DELETE', 'inc', 'inc_master', ?, ?, ?)", [req.session.user.id, id, `Deleted INC #${existing[0].inc_number}`, req.ip]);

    res.json({ success: true, data: { message: "INC record deleted." } });
  } catch (err) {
    console.error("INC delete error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to delete INC record." } });
  }
}));

router.post("/:id/revise", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ success: false, error: { message: "Invalid INC ID." } });

    const [rows] = await pool.execute("SELECT * FROM inc_master WHERE id = ? AND deleted_at IS NULL", [id]);
    const inc = rows[0];
    if (!inc) return res.status(404).json({ success: false, error: { message: "INC record not found." } });

    if (inc.status !== "approved") {
      return res.status(400).json({ success: false, error: { message: "Only approved INC records can be revised." } });
    }

    const { revision, change_summary, description } = req.body;
    if (!revision || !change_summary) {
      return res.status(400).json({ success: false, error: { message: "Revision code and change summary are required." } });
    }

    const [dupCheck] = await pool.execute("SELECT id FROM inc_master WHERE inc_number = ? AND revision = ? AND deleted_at IS NULL", [inc.inc_number, revision]);
    if (dupCheck.length > 0) {
      return res.status(400).json({ success: false, error: { message: `Revision ${revision} already exists for this INC.` } });
    }

    await pool.execute("UPDATE inc_master SET is_current = 0 WHERE inc_number = ? AND deleted_at IS NULL", [inc.inc_number]);

    const [newInc] = await pool.execute(
      `INSERT INTO inc_master (inc_number, revision, description, status, fsc_id, clql_id, nsn_id, bel_part_number, sap_code, drawing_id, vendor_id, cage_code_id, keywords, notes, is_current, created_by, updated_by)
       VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [inc.inc_number, revision, description || inc.description, inc.fsc_id, inc.clql_id, inc.nsn_id, inc.bel_part_number, inc.sap_code, inc.drawing_id, inc.vendor_id, inc.cage_code_id, inc.keywords, inc.notes, req.session.user.id, req.session.user.id]
    );

    const newIncId = newInc.insertId;

    const [prevMrc] = await pool.execute("SELECT * FROM mrc_values WHERE inc_id = ?", [id]);
    for (const mrc of prevMrc) {
      await pool.execute("INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES (?, ?, ?, ?)", [newIncId, mrc.mrc_id, mrc.mrc_value, mrc.mrc_slot]);
    }

    await pool.execute(
      "INSERT INTO inc_revisions (inc_id, revision, change_summary, created_by) VALUES (?, ?, ?, ?)",
      [newIncId, revision, change_summary, req.session.user.id]
    );

    await pool.execute("INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, details, ip_address) VALUES (?, 'CREATE', 'inc', 'inc_master', ?, ?, ?)", [req.session.user.id, newIncId, `Created revision ${revision} of INC #${inc.inc_number}: ${change_summary}`, req.ip]);

    const [created] = await pool.execute("SELECT * FROM inc_master WHERE id = ?", [newIncId]);
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    console.error("INC revise error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to create revision." } });
  }
}));

router.get("/:id/bom", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [incCheck] = await pool.execute("SELECT id FROM inc_master WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!incCheck[0]) return res.status(404).json({ success: false, error: { message: "INC not found." } });

    const [boms] = await pool.execute("SELECT * FROM bom WHERE inc_id = ? AND deleted_at IS NULL ORDER BY created_at DESC", [id]);
    if (boms.length === 0) return res.json({ success: true, data: { items: [] } });

    const bomId = boms[0].id;
    const [items] = await pool.execute("SELECT * FROM bom_items WHERE bom_id = ? ORDER BY sort_order, item_number", [bomId]);

    res.json({ success: true, data: { bom: boms[0], items } });
  } catch (err) {
    console.error("BOM load error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load BOM." } });
  }
}));

router.post("/:id/bom", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [incCheck] = await pool.execute("SELECT id FROM inc_master WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!incCheck[0]) return res.status(404).json({ success: false, error: { message: "INC not found." } });

    let [boms] = await pool.execute("SELECT id FROM bom WHERE inc_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1", [id]);
    let bomId;
    if (boms.length === 0) {
      const [result] = await pool.execute("INSERT INTO bom (inc_id, bom_number, title, created_by) VALUES (?, ?, ?, ?)", [id, `BOM-${id}-A`, `BOM for INC #${id}`, req.session.user.id]);
      bomId = result.insertId;
    } else {
      bomId = boms[0].id;
    }

    const { item_number, part_number, description, quantity, unit_of_measure, reference_designator, notes } = req.body;
    if (!item_number || !part_number || !description) {
      return res.status(400).json({ success: false, error: { message: "Item number, part number, and description are required." } });
    }

    const [maxOrder] = await pool.execute("SELECT MAX(sort_order) AS max_order FROM bom_items WHERE bom_id = ?", [bomId]);
    const nextOrder = (maxOrder[0].max_order || 0) + 1;

    await pool.execute(
      "INSERT INTO bom_items (bom_id, item_number, part_number, description, quantity, unit_of_measure, reference_designator, notes, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [bomId, item_number, part_number, description, quantity || 1, unit_of_measure || "EA", reference_designator || null, notes || null, nextOrder]
    );

    res.status(201).json({ success: true, data: { message: "BOM item added." } });
  } catch (err) {
    console.error("BOM add error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to add BOM item." } });
  }
}));

router.get("/:id/documents", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [docs] = await pool.execute(
      `SELECT d.*, u.name AS uploaded_by_name
       FROM documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.inc_id = ? AND d.deleted_at IS NULL AND d.is_current = 1
       ORDER BY d.created_at DESC`,
      [id]
    );
    res.json({ success: true, data: docs });
  } catch (err) {
    console.error("INC documents error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load documents." } });
  }
}));

router.get("/:id/revisions", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT ir.*, u.name AS created_by_name
       FROM inc_revisions ir
       LEFT JOIN users u ON ir.created_by = u.id
       WHERE ir.inc_id = ?
       ORDER BY ir.created_at DESC`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("INC revisions error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load revisions." } });
  }
}));

router.get("/:id/approvals", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT ar.*, u.name AS submitted_by_name
       FROM approval_requests ar
       LEFT JOIN users u ON ar.submitted_by = u.id
       WHERE ar.inc_id = ? AND ar.deleted_at IS NULL
       ORDER BY ar.created_at DESC`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("INC approvals error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load approvals." } });
  }
}));

router.get("/:id/audit", wrap(async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const [rows] = await pool.execute(
      `SELECT al.*, u.name AS user_name
       FROM audit_logs al
       LEFT JOIN users u ON al.user_id = u.id
       WHERE al.entity_type = 'inc_master' AND al.entity_id = ?
       ORDER BY al.created_at DESC`,
      [id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error("INC audit error:", err);
    res.status(500).json({ success: false, error: { message: "Failed to load audit trail." } });
  }
}));

module.exports = router;
