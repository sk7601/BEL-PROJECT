const pool = require('../config/database');

function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    next();
  };
}

async function requirePermission(permissionSlug) {
  return async (req, res, next) => {
    try {
      if (!req.session || !req.session.user) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const [rows] = await pool.query(
        `SELECT 1 FROM role_permissions rp
         JOIN permissions p ON rp.permission_id = p.id
         WHERE rp.role_id = ? AND p.slug = ?`,
        [req.session.user.roleId, permissionSlug]
      );
      if (rows.length === 0) {
        return res.status(403).json({ error: 'Insufficient permissions.' });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function sanitizeInput(str) {
  if (typeof str !== 'string') return str;
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

module.exports = { requireAuth, requireAdmin, requireRole, requirePermission, sanitizeInput };
