/**
 * BRAHMA — Session gate for privileged endpoints.
 *
 * Endpoints that run code or a shell command must never be reachable
 * anonymously: the backend is public, so "no token" means "anyone on the
 * internet". This reads the same session token /auth/me reads and refuses
 * guest tokens, because /auth/guest hands those out to anyone without
 * proving who is calling.
 */
const db = require('../db/database');

function readToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return (req.headers['x-auth-token'] || '').trim();
}

function requireAuth(req, res, next) {
  const token = readToken(req);

  if (!token) {
    return res.status(401).json({ error: 'Sign in to use this endpoint.' });
  }

  if (token.startsWith('guest_tok_')) {
    return res.status(403).json({ error: 'Guest sessions cannot run code or commands. Sign in first.' });
  }

  let session;
  try {
    session = db.prepare('SELECT user_id, expires_at FROM user_sessions WHERE token = ?').get(token);
  } catch (err) {
    console.error('[AUTH GATE] Session lookup failed:', err.message);
    return res.status(500).json({ error: 'Could not verify the session.' });
  }

  if (!session) {
    return res.status(401).json({ error: 'Session expired or invalid.' });
  }

  if (new Date(session.expires_at) < new Date()) {
    try {
      db.prepare('DELETE FROM user_sessions WHERE token = ?').run(token);
    } catch (_) {}
    return res.status(401).json({ error: 'Session expired. Please log in again.' });
  }

  req.auth = { userId: session.user_id, token };
  return next();
}

module.exports = requireAuth;
