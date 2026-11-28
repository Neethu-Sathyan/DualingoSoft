const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { db } = require('./db');

function secret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  let row = db.prepare("SELECT v FROM kv WHERE k = 'jwt_secret'").get();
  if (!row) {
    const v = crypto.randomBytes(48).toString('hex');
    db.prepare("INSERT INTO kv (k, v) VALUES ('jwt_secret', ?)").run(v);
    row = { v };
  }
  return row.v;
}
const SECRET = secret();
const TTL = process.env.JWT_TTL || '7d';

const sign = (user) => jwt.sign({ sub: String(user.id), username: user.username }, SECRET, { expiresIn: TTL });

/** Express middleware: requires `Authorization: Bearer <jwt>`. */
function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in.' });
  try {
    const p = jwt.verify(token, SECRET);
    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(Number(p.sub));
    if (!user) return res.status(401).json({ error: 'Account not found.' });
    req.userId = user.id;
    next();
  } catch {
    res.status(401).json({ error: 'Your session expired. Please log in again.' });
  }
}

module.exports = { sign, requireAuth };
