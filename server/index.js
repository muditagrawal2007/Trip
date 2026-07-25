const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3002;
const SESSION_TTL_HOURS = 24 * 30; // 30 days

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const db = new Database(path.join(__dirname, 'trip.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mobile TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS trips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    leader_user_id INTEGER NOT NULL,
    total_amount REAL NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (leader_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    is_leader INTEGER DEFAULT 0,
    joined_at TEXT DEFAULT (datetime('now')),
    UNIQUE(trip_id, user_id),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL,
    member_user_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    payment_type TEXT NOT NULL DEFAULT 'group',
    place TEXT,
    comment TEXT,
    status TEXT DEFAULT 'pending',
    verified_by_user_id INTEGER,
    verified_at TEXT,
    verification_comment TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (member_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER NOT NULL,
    from_user_id INTEGER NOT NULL,
    to_user_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    status TEXT DEFAULT 'pending',
    verified_by_user_id INTEGER,
    verified_at TEXT,
    verification_comment TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  );
`);

// ===== Auth helpers =====
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  const row = db.prepare(
    "SELECT s.*, u.id AS uid, u.name, u.mobile FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token = ? AND s.expires_at > datetime('now')"
  ).get(token);
  if (!row) return res.status(401).json({ error: 'Invalid or expired session' });
  req.user = { id: row.uid, name: row.name, mobile: row.mobile };
  req.token = token;
  next();
}

function normalizeMobile(m) {
  return String(m || '').replace(/\D/g, '').slice(-10);
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expiresAt);
  return token;
}

// ===== Auth endpoints =====
app.post('/auth/signup', (req, res) => {
  const { mobile, name, password } = req.body || {};
  const m = normalizeMobile(mobile);
  const n = String(name || '').trim();
  const p = String(password || '');
  if (!m || m.length !== 10) return res.status(400).json({ error: 'Mobile must be 10 digits' });
  if (!n) return res.status(400).json({ error: 'Name required' });
  if (p.length < 4) return res.status(400).json({ error: 'Password must be at least 4 characters' });
  if (db.prepare('SELECT 1 FROM users WHERE mobile = ?').get(m)) {
    return res.status(409).json({ error: 'Mobile already registered' });
  }
  const hash = bcrypt.hashSync(p, 10);
  const r = db.prepare('INSERT INTO users (mobile, name, password_hash) VALUES (?, ?, ?)').run(m, n, hash);
  const userId = r.lastInsertRowid;
  const token = createSession(userId);
  res.json({ token, user: { id: userId, mobile: m, name: n } });
});

app.post('/auth/login', (req, res) => {
  const { mobile, password } = req.body || {};
  const m = normalizeMobile(mobile);
  const p = String(password || '');
  if (!m || !p) return res.status(400).json({ error: 'Mobile and password required' });
  const user = db.prepare('SELECT * FROM users WHERE mobile = ?').get(m);
  if (!user || !bcrypt.compareSync(p, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid mobile or password' });
  }
  const token = createSession(user.id);
  res.json({ token, user: { id: user.id, mobile: user.mobile, name: user.name } });
});

app.get('/auth/me', auth, (req, res) => {
  res.json({ user: req.user });
});

app.post('/auth/logout', auth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
  res.json({ ok: true });
});

// ===== Trips =====
app.get('/api/trips', auth, (req, res) => {
  const trips = db.prepare(`
    SELECT t.* FROM trips t
    JOIN members m ON m.trip_id = t.id
    WHERE m.user_id = ?
    GROUP BY t.id
    ORDER BY t.id DESC
  `).all(req.user.id);
  res.json(trips);
});

app.post('/api/trips', auth, (req, res) => {
  const { name, members } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Trip name required' });
  const tripInsert = db.prepare('INSERT INTO trips (name, leader_user_id, total_amount) VALUES (?, ?, ?)');
  const memberInsert = db.prepare('INSERT INTO members (trip_id, user_id, is_leader) VALUES (?, ?, ?)');
  const addUser = db.prepare('INSERT INTO users (mobile, name, password_hash) VALUES (?, ?, ?)');
  const findUser = db.prepare('SELECT id FROM users WHERE mobile = ?');

  const txn = db.transaction(() => {
    const tripRes = tripInsert.run(name.trim(), req.user.id, 0);
    const tripId = tripRes.lastInsertRowid;
    memberInsert.run(tripId, req.user.id, 1);
    if (Array.isArray(members)) {
      for (const m of members) {
        if (!m) continue;
        const phone = normalizeMobile(m.mobile);
        const mName = String(m.name || '').trim();
        if (!phone || phone.length !== 10 || !mName) continue;
        let userId = findUser.get(phone)?.id;
        if (!userId) {
          const hash = bcrypt.hashSync(phone, 10);
          const ur = addUser.run(phone, mName, hash);
          userId = ur.lastInsertRowid;
        }
        try {
          memberInsert.run(tripId, userId, 0);
        } catch (e) { /* already member */ }
      }
    }
    return tripId;
  });
  const tripId = txn();
  const trip = db.prepare(`
    SELECT t.*, u.name AS leader_name, u.mobile AS leader_mobile
    FROM trips t JOIN users u ON t.leader_user_id = u.id WHERE t.id = ?
  `).get(tripId);
  const memberList = db.prepare(`
    SELECT m.id, m.trip_id, m.user_id, m.is_leader, u.name, u.mobile
    FROM members m JOIN users u ON m.user_id = u.id WHERE m.trip_id = ?
    ORDER BY m.is_leader DESC, u.name
  `).all(tripId);
  res.json({ ...trip, members: memberList });
});

app.get('/api/trips/:id', auth, (req, res) => {
  const trip = db.prepare(`
    SELECT t.*, u.name AS leader_name, u.mobile AS leader_mobile
    FROM trips t JOIN users u ON t.leader_user_id = u.id WHERE t.id = ?
  `).get(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  const isMember = db.prepare('SELECT 1 FROM members WHERE trip_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Not a member of this trip' });
  const members = db.prepare(`
    SELECT m.id, m.trip_id, m.user_id, m.is_leader, u.name, u.mobile
    FROM members m JOIN users u ON m.user_id = u.id WHERE m.trip_id = ?
    ORDER BY m.is_leader DESC, u.name
  `).all(req.params.id);
  const payments = db.prepare(`
    SELECT p.*, u.name AS member_name, v.name AS verified_by_name
    FROM payments p
    JOIN users u ON p.member_user_id = u.id
    LEFT JOIN users v ON p.verified_by_user_id = v.id
    WHERE p.trip_id = ?
    ORDER BY p.created_at DESC
  `).all(req.params.id);

  const settlements = db.prepare(`
    SELECT s.*,
           f.name AS from_name, f.mobile AS from_mobile,
           t.name AS to_name, t.mobile AS to_mobile,
           v.name AS verified_by_name
    FROM settlements s
    JOIN users f ON s.from_user_id = f.id
    JOIN users t ON s.to_user_id = t.id
    LEFT JOIN users v ON s.verified_by_user_id = v.id
    WHERE s.trip_id = ?
    ORDER BY s.created_at DESC
  `).all(req.params.id);

  // --- Balance math ---
  // Only 'group' payments count toward the trip total. 'self' payments are personal and excluded.
  const verifiedGroupTotal = payments
    .filter(p => p.status === 'verified' && (p.payment_type || 'group') === 'group')
    .reduce((s, p) => s + Number(p.amount), 0);
  const runningTotal = verifiedGroupTotal;
  const memberCount = members.length || 1;
  const perPersonShare = runningTotal / memberCount;

  // Per-member: net = (verified group payments they made) + (settled_out) - (settled_in) - perPersonShare
  // Positive net = they are owed money. Negative net = they owe money.
  const balances = {};
  for (const m of members) {
    let contributed = 0;
    let selfTotal = 0;
    let settledIn = 0;
    let settledOut = 0;
    for (const p of payments) {
      if (p.status !== 'verified') continue;
      if (p.member_user_id !== m.user_id) continue;
      if ((p.payment_type || 'group') === 'group') {
        contributed += Number(p.amount);
      } else {
        selfTotal += Number(p.amount);
      }
    }
    for (const s of settlements) {
      if (s.status !== 'verified') continue;
      if (s.to_user_id === m.user_id) settledIn += Number(s.amount);
      if (s.from_user_id === m.user_id) settledOut += Number(s.amount);
    }
    const net = (contributed + settledOut - settledIn) - perPersonShare;
    balances[m.user_id] = {
      contributed,
      self_total: selfTotal,
      settled_in: settledIn,
      settled_out: settledOut,
      per_person_share: perPersonShare,
      net,
    };
  }

  // --- Simplified settlements: who should pay whom to settle all debts ---
  // Greedy: pair largest creditor (highest +net) with largest debtor (lowest -net)
  const creditors = []; // is owed money
  const debtors = [];   // owes money
  for (const m of members) {
    const b = balances[m.user_id];
    if (b.net > 0.5) creditors.push({ user_id: m.user_id, name: m.name, amount: b.net });
    else if (b.net < -0.5) debtors.push({ user_id: m.user_id, name: m.name, amount: -b.net });
  }
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);
  const suggestions = [];
  let ci = 0, di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci], d = debtors[di];
    const pay = Math.min(c.amount, d.amount);
    if (pay > 0.5) {
      suggestions.push({ from_user_id: d.user_id, from_name: d.name, to_user_id: c.user_id, to_name: c.name, amount: pay });
    }
    c.amount -= pay;
    d.amount -= pay;
    if (c.amount < 0.5) ci++;
    if (d.amount < 0.5) di++;
  }

  res.json({
    ...trip,
    members,
    payments,
    settlements,
    running_total: runningTotal,
    per_person_share: perPersonShare,
    balances,
    settlement_suggestions: suggestions,
    current_user_id: req.user.id,
  });
});

app.delete('/api/trips/:id', auth, (req, res) => {
  const trip = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.leader_user_id !== req.user.id) return res.status(403).json({ error: 'Only the leader can delete this trip' });
  db.prepare('DELETE FROM trips WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ===== Members =====
app.post('/api/trips/:id/members', auth, (req, res) => {
  const trip = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (trip.leader_user_id !== req.user.id) return res.status(403).json({ error: 'Only the leader can add members' });
  const { mobile, name } = req.body || {};
  const phone = normalizeMobile(mobile);
  const n = String(name || '').trim();
  if (!phone || phone.length !== 10) return res.status(400).json({ error: 'Mobile must be 10 digits' });
  if (!n) return res.status(400).json({ error: 'Name required' });
  let userId = db.prepare('SELECT id FROM users WHERE mobile = ?').get(phone)?.id;
  if (!userId) {
    const hash = bcrypt.hashSync(phone, 10);
    const r = db.prepare('INSERT INTO users (mobile, name, password_hash) VALUES (?, ?, ?)').run(phone, n, hash);
    userId = r.lastInsertRowid;
  }
  try {
    db.prepare('INSERT INTO members (trip_id, user_id, is_leader) VALUES (?, ?, 0)').run(req.params.id, userId);
  } catch (e) {
    return res.status(409).json({ error: 'User is already a member' });
  }
  const member = db.prepare(`
    SELECT m.id, m.trip_id, m.user_id, m.is_leader, u.name, u.mobile
    FROM members m JOIN users u ON m.user_id = u.id WHERE m.user_id = ? AND m.trip_id = ?
  `).get(userId, req.params.id);
  res.json(member);
});

// ===== Payments =====
app.post('/api/trips/:id/payments', auth, (req, res) => {
  const trip = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  const isMember = db.prepare('SELECT 1 FROM members WHERE trip_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Not a member of this trip' });
  const { amount, place, comment, payment_type } = req.body || {};
  const amt = Number(amount);
  if (!amt || amt <= 0) return res.status(400).json({ error: 'Amount must be positive' });
  // payment_type: 'group' (shared expense, splits among all members) or 'self' (member's own expense, doesn't affect others)
  const ptype = payment_type === 'self' ? 'self' : 'group';
  const r = db.prepare(`
    INSERT INTO payments (trip_id, member_user_id, amount, payment_type, place, comment, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `).run(req.params.id, req.user.id, amt, ptype, (place || '').trim() || null, (comment || '').trim() || null);
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(r.lastInsertRowid);
  res.json(payment);
});

app.patch('/api/payments/:id/verify', auth, (req, res) => {
  const payment = db.prepare(`
    SELECT p.*, t.leader_user_id FROM payments p JOIN trips t ON p.trip_id = t.id WHERE p.id = ?
  `).get(req.params.id);
  if (!payment) return res.status(404).json({ error: 'Payment not found' });
  if (payment.leader_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the trip leader can verify payments' });
  }
  const { action, verification_comment } = req.body || {};
  const status = action === 'verify' ? 'verified' : action === 'reject' ? 'rejected' : null;
  if (!status) return res.status(400).json({ error: 'action must be verify or reject' });
  db.prepare(
    "UPDATE payments SET status = ?, verified_by_user_id = ?, verified_at = datetime('now'), verification_comment = ? WHERE id = ?"
  ).run(status, req.user.id, (verification_comment || '').trim() || null, req.params.id);
  res.json(db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id));
});

app.delete('/api/payments/:id', auth, (req, res) => {
  const payment = db.prepare(`
    SELECT p.*, t.leader_user_id FROM payments p JOIN trips t ON p.trip_id = t.id WHERE p.id = ?
  `).get(req.params.id);
  if (!payment) return res.status(404).json({ error: 'Payment not found' });
  const isOwner = payment.member_user_id === req.user.id;
  const isLeader = payment.leader_user_id === req.user.id;
  if (!isOwner && !isLeader) return res.status(403).json({ error: 'Not allowed' });
  db.prepare('DELETE FROM payments WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ===== Settlements (P2P) =====
app.post('/api/trips/:id/settlements', auth, (req, res) => {
  const trip = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.id);
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  const isMember = db.prepare('SELECT 1 FROM members WHERE trip_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Not a member of this trip' });
  const { to_user_id, amount, comment } = req.body || {};
  const amt = Number(amount);
  if (!amt || amt <= 0) return res.status(400).json({ error: 'Amount must be positive' });
  if (!to_user_id) return res.status(400).json({ error: 'to_user_id required' });
  if (Number(to_user_id) === req.user.id) return res.status(400).json({ error: 'Cannot settle with yourself' });
  const otherIsMember = db.prepare('SELECT 1 FROM members WHERE trip_id = ? AND user_id = ?').get(req.params.id, to_user_id);
  if (!otherIsMember) return res.status(400).json({ error: 'Recipient is not a member of this trip' });
  const r = db.prepare(`
    INSERT INTO settlements (trip_id, from_user_id, to_user_id, amount, status)
    VALUES (?, ?, ?, ?, 'pending')
  `).run(req.params.id, req.user.id, to_user_id, amt);
  const settlement = db.prepare(`
    SELECT s.*, f.name AS from_name, t.name AS to_name
    FROM settlements s
    JOIN users f ON s.from_user_id = f.id
    JOIN users t ON s.to_user_id = t.id
    WHERE s.id = ?
  `).get(r.lastInsertRowid);
  res.json(settlement);
});

app.patch('/api/settlements/:id/confirm', auth, (req, res) => {
  // The RECEIVER (to_user_id) confirms they actually received the money.
  const settlement = db.prepare('SELECT * FROM settlements WHERE id = ?').get(req.params.id);
  if (!settlement) return res.status(404).json({ error: 'Settlement not found' });
  if (settlement.to_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the recipient can confirm receipt' });
  }
  const { verification_comment } = req.body || {};
  db.prepare(
    "UPDATE settlements SET status = 'verified', verified_by_user_id = ?, verified_at = datetime('now'), verification_comment = ? WHERE id = ?"
  ).run(req.user.id, (verification_comment || '').trim() || null, req.params.id);
  res.json(db.prepare('SELECT * FROM settlements WHERE id = ?').get(req.params.id));
});

app.patch('/api/settlements/:id/dispute', auth, (req, res) => {
  // The RECEIVER (to_user_id) can dispute if they didn't actually receive the money.
  const settlement = db.prepare('SELECT * FROM settlements WHERE id = ?').get(req.params.id);
  if (!settlement) return res.status(404).json({ error: 'Settlement not found' });
  if (settlement.to_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the recipient can dispute' });
  }
  const { verification_comment } = req.body || {};
  db.prepare(
    "UPDATE settlements SET status = 'rejected', verified_by_user_id = ?, verified_at = datetime('now'), verification_comment = ? WHERE id = ?"
  ).run(req.user.id, (verification_comment || '').trim() || null, req.params.id);
  res.json(db.prepare('SELECT * FROM settlements WHERE id = ?').get(req.params.id));
});

app.delete('/api/settlements/:id', auth, (req, res) => {
  const settlement = db.prepare(`
    SELECT s.*, t.leader_user_id FROM settlements s JOIN trips t ON s.trip_id = t.id WHERE s.id = ?
  `).get(req.params.id);
  if (!settlement) return res.status(404).json({ error: 'Settlement not found' });
  const isPayer = settlement.from_user_id === req.user.id;
  const isReceiver = settlement.to_user_id === req.user.id;
  const isLeader = settlement.leader_user_id === req.user.id;
  if (!isPayer && !isReceiver && !isLeader) return res.status(403).json({ error: 'Not allowed' });
  db.prepare('DELETE FROM settlements WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`TRIP server listening on http://localhost:${PORT}`);
});