const crypto = require('crypto');

function generateCsrfToken(req) {
  const token = crypto.randomBytes(32).toString('hex');
  if (!req.session.csrfTokens) {
    req.session.csrfTokens = [];
  }
  req.session.csrfTokens.push(token);
  if (req.session.csrfTokens.length > 10) {
    req.session.csrfTokens = req.session.csrfTokens.slice(-10);
  }
  return token;
}

function csrfProtection(req, res, next) {
  if (!req.session) {
    return res.status(500).json({ error: 'Session not initialized.' });
  }

  const token = generateCsrfToken(req);
  res.setHeader('X-CSRF-Token', token);

  const unsafeMethods = ['POST', 'PUT', 'DELETE', 'PATCH'];
  if (!unsafeMethods.includes(req.method)) {
    return next();
  }

  const skipPaths = ['/api/auth/login'];
  if (skipPaths.some(p => req.path.startsWith(p))) {
    return next();
  }

  const headerToken = req.headers['x-csrf-token'];
  if (!headerToken) {
    return res.status(403).json({ error: 'CSRF token missing from request.' });
  }

  if (!req.session.csrfTokens || req.session.csrfTokens.length === 0) {
    return res.status(403).json({ error: 'CSRF token not found in session.' });
  }

  const idx = req.session.csrfTokens.indexOf(headerToken);
  if (idx === -1) {
    return res.status(403).json({ error: 'Invalid CSRF token.' });
  }

  req.session.csrfTokens.splice(idx, 1);
  next();
}

function getCsrfToken(req) {
  return req.session && req.session.csrfTokens
    ? req.session.csrfTokens[req.session.csrfTokens.length - 1]
    : null;
}

module.exports = { csrfProtection, generateCsrfToken, getCsrfToken };
