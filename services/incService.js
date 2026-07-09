const pool = require('../config/database');
const { addAuditLog } = require('./authService');

async function list(query) {
  try {
    const page = parseInt(query.page) || 1;
    const perPage = parseInt(query.perPage) || 20;
    const offset = (page - 1) * perPage;
    const search = query.search || '';
    const status = query.status || '';
    const fscId = query.fscId || '';
    const sortBy = query.sortBy || 'created_at';
    const sortDir = (query.sortDir || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const allowedSort = ['created_at', 'inc_number', 'status', 'revision', 'updated_at'];
    if (!allowedSort.includes(sortBy)) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid sort field.' } };
    }

    let where = 'WHERE i.deleted_at IS NULL';
    const params = [];

    if (search) {
      where += ' AND (i.inc_number LIKE ? OR i.description LIKE ? OR i.bel_part_number LIKE ? OR i.keywords LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }
    if (status) {
      where += ' AND i.status = ?';
      params.push(status);
    }
    if (fscId) {
      where += ' AND i.fsc_id = ?';
      params.push(fscId);
    }

    const countSql = `SELECT COUNT(*) as total FROM inc_master i ${where}`;
    const [countRows] = await pool.query(countSql, params);
    const total = countRows[0].total;

    const sql = `
      SELECT i.*, fsc.fsc_code, fsc.description as fsc_description,
             clql.clql_code, clql.description as clql_description,
             nsn.nsn_number, nsn.description as nsn_description,
             d.drawing_number, d.title as drawing_title,
             v.vendor_code, v.vendor_name,
             cc.cage_code,
             creator.first_name as created_by_first, creator.last_name as created_by_last,
             approver.first_name as approved_by_first, approver.last_name as approved_by_last
      FROM inc_master i
      LEFT JOIN fsc_master fsc ON i.fsc_id = fsc.id
      LEFT JOIN clql_master clql ON i.clql_id = clql.id
      LEFT JOIN nsn_master nsn ON i.nsn_id = nsn.id
      LEFT JOIN drawings d ON i.drawing_id = d.id
      LEFT JOIN vendors v ON i.vendor_id = v.id
      LEFT JOIN cage_codes cc ON i.cage_code_id = cc.id
      LEFT JOIN users creator ON i.created_by = creator.id
      LEFT JOIN users approver ON i.approved_by = approver.id
      ${where}
      ORDER BY i.${sortBy} ${sortDir}
      LIMIT ? OFFSET ?`;
    params.push(perPage, offset);

    const [rows] = await pool.query(sql, params);
    return {
      success: true,
      data: {
        items: rows,
        pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) },
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function get(id) {
  try {
    const [rows] = await pool.query(
      `SELECT i.*, fsc.fsc_code, fsc.description as fsc_description,
              clql.clql_code, clql.description as clql_description,
              nsn.nsn_number, nsn.description as nsn_description,
              d.drawing_number, d.title as drawing_title,
              v.vendor_code, v.vendor_name,
              cc.cage_code,
              creator.first_name as created_by_first, creator.last_name as created_by_last,
              approver.first_name as approved_by_first, approver.last_name as approved_by_last
       FROM inc_master i
       LEFT JOIN fsc_master fsc ON i.fsc_id = fsc.id
       LEFT JOIN clql_master clql ON i.clql_id = clql.id
       LEFT JOIN nsn_master nsn ON i.nsn_id = nsn.id
       LEFT JOIN drawings d ON i.drawing_id = d.id
       LEFT JOIN vendors v ON i.vendor_id = v.id
       LEFT JOIN cage_codes cc ON i.cage_code_id = cc.id
       LEFT JOIN users creator ON i.created_by = creator.id
       LEFT JOIN users approver ON i.approved_by = approver.id
       WHERE i.id = ? AND i.deleted_at IS NULL`,
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'INC not found.' } };
    }
    const inc = rows[0];

    const [mrcValues] = await pool.query(
      `SELECT mv.*, m.mrc_code, m.mrc_name, m.data_type
       FROM mrc_values mv
       JOIN mrc_master m ON mv.mrc_id = m.id
       WHERE mv.inc_id = ?`,
      [id]
    );
    inc.mrc_values = mrcValues;

    const [projectLinks] = await pool.query(
      `SELECT p.id, p.project_code, p.name
       FROM inc_project_links ipl
       JOIN projects p ON ipl.project_id = p.id
       WHERE ipl.inc_id = ? AND p.deleted_at IS NULL`,
      [id]
    );
    inc.projects = projectLinks;

    return { success: true, data: inc };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function create(input, userId) {
  try {
    const {
      incNumber, description, fscId, clqlId, nsnId, belPartNumber, sapCode,
      drawingId, vendorId, cageCodeId, keywords, notes, mrcValues,
      bomNumber, bomTitle, bomItems,
    } = input;

    if (!incNumber || !description) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'INC number and description are required.' } };
    }

    const [existing] = await pool.query(
      'SELECT id FROM inc_master WHERE inc_number = ? AND revision = ? AND deleted_at IS NULL',
      [incNumber, 'A']
    );
    if (existing.length > 0) {
      return { success: false, error: { code: 'DUPLICATE', message: 'INC number already exists.' } };
    }

    const [result] = await pool.query(
      `INSERT INTO inc_master (inc_number, description, status, revision, fsc_id, clql_id, nsn_id,
        bel_part_number, sap_code, drawing_id, vendor_id, cage_code_id, keywords, notes,
        is_current, created_by, updated_by)
       VALUES (?, ?, 'draft', 'A', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [incNumber, description, fscId || null, clqlId || null, nsnId || null,
       belPartNumber || null, sapCode || null, drawingId || null, vendorId || null,
       cageCodeId || null, keywords || null, notes || null, userId, userId]
    );
    const incId = result.insertId;

    if (mrcValues && Array.isArray(mrcValues)) {
      for (const mv of mrcValues) {
        if (mv.mrcId && mv.value) {
          const slot = mv.slot || 1;
          await pool.query(
            'INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES (?, ?, ?, ?)',
            [incId, mv.mrcId, mv.value, slot]
          );
        }
      }
    }

    if (bomNumber && bomTitle) {
      const [bomResult] = await pool.query(
        'INSERT INTO bom (inc_id, bom_number, title, revision, created_by) VALUES (?, ?, ?, ?, ?)',
        [incId, bomNumber, bomTitle, 'A', userId]
      );
      const bomId = bomResult.insertId;

      if (bomItems && Array.isArray(bomItems)) {
        for (let i = 0; i < bomItems.length; i++) {
          const item = bomItems[i];
          await pool.query(
            `INSERT INTO bom_items (bom_id, item_number, part_number, description, quantity,
              unit_of_measure, reference_designator, child_inc_id, notes, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [bomId, item.itemNumber || String(i + 1).padStart(3, '0'), item.partNumber, item.description || '',
             item.quantity || 1, item.unitOfMeasure || 'EA', item.referenceDesignator || null,
             item.childIncId || null, item.notes || null, i + 1]
          );
        }
      }
    }

    await addAuditLog(userId, 'INC_CREATED', 'inc', 'inc', incId, null, { incNumber, description }, null, null, `Created INC ${incNumber}`);

    return { success: true, data: { id: incId, message: 'INC created successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function update(id, input, userId) {
  try {
    const [existing] = await pool.query(
      'SELECT * FROM inc_master WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'INC not found.' } };
    }
    const inc = existing[0];

    const allowedFields = [
      'description', 'fscId', 'clqlId', 'nsnId', 'belPartNumber', 'sapCode',
      'drawingId', 'vendorId', 'cageCodeId', 'keywords', 'notes', 'status',
    ];
    const updates = [];
    const params = [];

    for (const field of allowedFields) {
      const snakeField = field.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);
      if (input[field] !== undefined) {
        updates.push(`${snakeField} = ?`);
        params.push(input[field]);
      }
    }

    if (updates.length === 0) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'No fields to update.' } };
    }

    updates.push('updated_by = ?');
    params.push(userId);
    params.push(id);

    await pool.query(
      `UPDATE inc_master SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    if (input.mrcValues && Array.isArray(input.mrcValues)) {
      await pool.query('DELETE FROM mrc_values WHERE inc_id = ?', [id]);
      for (const mv of input.mrcValues) {
        if (mv.mrcId && mv.value) {
          await pool.query(
            'INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES (?, ?, ?, ?)',
            [id, mv.mrcId, mv.value, mv.slot || 1]
          );
        }
      }
    }

    await addAuditLog(userId, 'INC_UPDATED', 'inc', 'inc', id, inc, input, null, null, `Updated INC ${inc.inc_number}`);

    return { success: true, data: { message: 'INC updated successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function deleteInc(id, userId) {
  try {
    const [existing] = await pool.query(
      'SELECT * FROM inc_master WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'INC not found.' } };
    }
    const inc = existing[0];

    await pool.query(
      'UPDATE inc_master SET deleted_at = NOW(), updated_by = ? WHERE id = ?',
      [userId, id]
    );

    await addAuditLog(userId, 'INC_DELETED', 'inc', 'inc', id, inc, null, null, null, `Deleted INC ${inc.inc_number}`);

    return { success: true, data: { message: 'INC deleted successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function revise(id, input, userId) {
  try {
    const [existing] = await pool.query(
      'SELECT * FROM inc_master WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'INC not found.' } };
    }
    const inc = existing[0];

    const newRevision = incrementRevision(inc.revision);

    const [result] = await pool.query(
      `INSERT INTO inc_master (inc_number, description, status, revision, fsc_id, clql_id, nsn_id,
        bel_part_number, sap_code, drawing_id, vendor_id, cage_code_id, keywords, notes,
        is_current, created_by, updated_by)
       VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [inc.inc_number, input.description || inc.description, newRevision,
       input.fscId !== undefined ? input.fscId : inc.fsc_id,
       input.clqlId !== undefined ? input.clqlId : inc.clql_id,
       input.nsnId !== undefined ? input.nsnId : inc.nsn_id,
       input.belPartNumber !== undefined ? input.belPartNumber : inc.bel_part_number,
       input.sapCode !== undefined ? input.sapCode : inc.sap_code,
       input.drawingId !== undefined ? input.drawingId : inc.drawing_id,
       input.vendorId !== undefined ? input.vendorId : inc.vendor_id,
       input.cageCodeId !== undefined ? input.cageCodeId : inc.cage_code_id,
       input.keywords !== undefined ? input.keywords : inc.keywords,
       input.notes !== undefined ? input.notes : inc.notes,
       userId, userId]
    );
    const newIncId = result.insertId;

    await pool.query('UPDATE inc_master SET is_current = 0 WHERE id = ?', [id]);

    await pool.query(
      `INSERT INTO inc_revisions (inc_id, revision, change_summary, changed_fields, previous_data, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, newRevision, input.changeSummary || `Revision ${newRevision} created`, JSON.stringify(input), JSON.stringify(inc), userId]
    );

    await pool.query(
      `INSERT INTO revisions (entity_type, entity_id, revision, change_summary, previous_data, created_by)
       VALUES ('inc', ?, ?, ?, ?, ?)`,
      [newIncId, newRevision, input.changeSummary || `Revision ${newRevision} created`, JSON.stringify(inc), userId]
    );

    await addAuditLog(userId, 'INC_REVISED', 'inc', 'inc', newIncId, inc, { newRevision, ...input }, null, null,
      `Revised INC ${inc.inc_number} from ${inc.revision} to ${newRevision}`);

    return { success: true, data: { id: newIncId, revision: newRevision, message: `Revision ${newRevision} created.` } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

function incrementRevision(rev) {
  const match = rev.match(/^([A-Z]+)(\d*)$/);
  if (match) {
    const letters = match[1];
    const num = match[2] ? parseInt(match[2]) : 0;
    if (letters.length === 1 && letters !== 'Z') {
      return String.fromCharCode(letters.charCodeAt(0) + 1);
    }
    return letters + (num + 1);
  }
  return 'B';
}

async function getBom(incId) {
  try {
    const [boms] = await pool.query(
      `SELECT b.*, u.first_name as created_by_first, u.last_name as created_by_last
       FROM bom b
       LEFT JOIN users u ON b.created_by = u.id
       WHERE b.inc_id = ? AND b.deleted_at IS NULL
       ORDER BY b.created_at DESC`,
      [incId]
    );
    for (const bom of boms) {
      const [items] = await pool.query(
        `SELECT bi.*, ci.inc_number as child_inc_number, ci.description as child_inc_description
         FROM bom_items bi
         LEFT JOIN inc_master ci ON bi.child_inc_id = ci.id
         WHERE bi.bom_id = ?
         ORDER BY bi.sort_order`,
        [bom.id]
      );
      bom.items = items;
    }
    return { success: true, data: boms };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function addBomItem(incId, input, userId) {
  try {
    const { bomId, itemNumber, partNumber, description, quantity, unitOfMeasure,
            referenceDesignator, childIncId, notes } = input;

    if (!bomId || !itemNumber || !partNumber) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'bomId, itemNumber, and partNumber are required.' } };
    }

    const [boms] = await pool.query(
      'SELECT id FROM bom WHERE id = ? AND inc_id = ? AND deleted_at IS NULL',
      [bomId, incId]
    );
    if (boms.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'BOM not found.' } };
    }

    const [result] = await pool.query(
      `INSERT INTO bom_items (bom_id, item_number, part_number, description, quantity,
        unit_of_measure, reference_designator, child_inc_id, notes, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [bomId, itemNumber, partNumber, description || '', quantity || 1,
       unitOfMeasure || 'EA', referenceDesignator || null, childIncId || null, notes || null, 0]
    );

    await addAuditLog(userId, 'BOM_ITEM_ADDED', 'inc', 'bom_item', result.insertId, null, input, null, null, 'BOM item added');

    return { success: true, data: { id: result.insertId, message: 'BOM item added.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getDocuments(incId) {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM documents WHERE inc_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`,
      [incId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getRevisions(incId) {
  try {
    const [rows] = await pool.query(
      `SELECT r.*, u.first_name, u.last_name
       FROM inc_revisions r
       LEFT JOIN users u ON r.created_by = u.id
       WHERE r.inc_id = ?
       ORDER BY r.created_at DESC`,
      [incId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getApprovals(incId) {
  try {
    const [rows] = await pool.query(
      `SELECT ar.*, u1.first_name as submitted_by_first, u1.last_name as submitted_by_last,
              u2.first_name as engineer_first, u2.last_name as engineer_last,
              u3.first_name as approver_first, u3.last_name as approver_last
       FROM approval_requests ar
       LEFT JOIN users u1 ON ar.submitted_by = u1.id
       LEFT JOIN users u2 ON ar.engineer_id = u2.id
       LEFT JOIN users u3 ON ar.approver_id = u3.id
       WHERE ar.inc_id = ? AND ar.deleted_at IS NULL
       ORDER BY ar.created_at DESC`,
      [incId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getAuditTrail(incId) {
  try {
    const [rows] = await pool.query(
      `SELECT al.*, u.first_name, u.last_name
       FROM audit_logs al
       LEFT JOIN users u ON al.user_id = u.id
       WHERE al.entity_type = 'inc' AND al.entity_id = ?
       ORDER BY al.created_at DESC`,
      [incId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getMasters() {
  try {
    const [fsc] = await pool.query(
      'SELECT id, fsc_code, description FROM fsc_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY fsc_code'
    );
    const [clql] = await pool.query(
      'SELECT id, clql_code, description, fsc_id FROM clql_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY clql_code'
    );
    const [mrc] = await pool.query(
      'SELECT id, mrc_code, mrc_name, description, data_type FROM mrc_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY mrc_code'
    );
    const [nsn] = await pool.query(
      'SELECT id, nsn_number, description, fsc_id FROM nsn_master WHERE is_active = 1 AND deleted_at IS NULL ORDER BY nsn_number'
    );
    const [drawings] = await pool.query(
      'SELECT id, drawing_number, title, revision FROM drawings WHERE is_active = 1 AND deleted_at IS NULL ORDER BY drawing_number'
    );
    const [vendors] = await pool.query(
      'SELECT id, vendor_code, vendor_name, contact_person, email, phone, country FROM vendors WHERE is_active = 1 AND deleted_at IS NULL ORDER BY vendor_name'
    );
    const [cageCodes] = await pool.query(
      'SELECT id, cage_code, company_name, country FROM cage_codes WHERE is_active = 1 AND deleted_at IS NULL ORDER BY cage_code'
    );

    return {
      success: true,
      data: { fsc, clql, mrc, nsn, drawings, vendors, cageCodes },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getStats() {
  try {
    const [rows] = await pool.query(
      `SELECT status, COUNT(*) as count FROM inc_master WHERE deleted_at IS NULL GROUP BY status`
    );
    const [totalRow] = await pool.query(
      `SELECT COUNT(*) as total FROM inc_master WHERE deleted_at IS NULL`
    );
    return {
      success: true,
      data: {
        total: totalRow[0].total,
        byStatus: rows.reduce((acc, r) => { acc[r.status] = r.count; return acc; }, {}),
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

module.exports = {
  list, get, create, update, delete: deleteInc, revise,
  getBom, addBomItem, getDocuments, getRevisions, getApprovals,
  getAuditTrail, getMasters, getStats,
};
