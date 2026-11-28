const path = require('path');
const fs = require('fs');

// Two storage modes, same synchronous API:
//  * Local (default): a SQLite file via Node's built-in node:sqlite.
//  * Cloud (TURSO_DATABASE_URL set): a Turso/libSQL embedded replica. Reads come from a
//    local copy, writes go to the Turso database, so data survives restarts on free
//    hosts whose disk is wiped (e.g. Render free web services).
const TURSO_URL = process.env.TURSO_DATABASE_URL;
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'dualigosoft.db');
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });

let raw;
let mode;
if (TURSO_URL) {
  const Libsql = require('libsql');
  try {
    raw = new Libsql(file === ':memory:' ? path.join(require('os').tmpdir(), 'dualigosoft-replica.db') : file, {
      syncUrl: TURSO_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
      syncPeriod: Number(process.env.TURSO_SYNC_SECONDS || 60),
      readYourWrites: true,
    });
    raw.sync();
  } catch (e) {
    console.error(`\nCould not connect to the Turso database at ${TURSO_URL}.\nCheck TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (see DEPLOY.md).\n${e.message}\n`);
    process.exit(1);
  }
  mode = 'turso';
} else if (process.env.DB_DRIVER === 'libsql') {
  // Same driver as cloud mode but local only; used by `npm run test:libsql`.
  raw = new (require('libsql'))(file);
  mode = 'libsql';
} else {
  const { DatabaseSync } = require('node:sqlite');
  raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL;');
  mode = 'sqlite';
}

// Thin adapter so both drivers behave the same (libsql adds a `_metadata` key to rows).
const clean = (row) => { if (row && typeof row === 'object' && '_metadata' in row) delete row._metadata; return row; };
const db = {
  mode,
  exec: (sql) => raw.exec(sql),
  prepare(sql) {
    const st = raw.prepare(sql);
    return {
      get: (...a) => clean(st.get(...a)),
      all: (...a) => st.all(...a).map(clean),
      run: (...a) => { const r = st.run(...a); return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }; },
    };
  },
  sync: () => (mode === 'turso' ? raw.sync() : null),
};
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  username              TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email                 TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash         TEXT NOT NULL,
  display_name          TEXT NOT NULL,
  timezone              TEXT NOT NULL DEFAULT 'UTC',
  tz_changed_at         TEXT,
  reminder_time         TEXT NOT NULL DEFAULT '20:00',
  notifications_on      INTEGER NOT NULL DEFAULT 1,
  track                 TEXT,             -- 'python' | 'cpp'
  level                 TEXT,             -- 'beginner' | 'intermediate' | 'advanced'
  coins                 INTEGER NOT NULL DEFAULT 0,
  xp                    INTEGER NOT NULL DEFAULT 0,
  -- streak
  current_streak        INTEGER NOT NULL DEFAULT 0,
  longest_streak        INTEGER NOT NULL DEFAULT 0,
  total_days            INTEGER NOT NULL DEFAULT 0,
  last_completed_date   TEXT,             -- last local date a task was completed
  streak_through_date   TEXT,             -- last local date covered (completed / freeze / repaired)
  -- freeze
  freezes               INTEGER NOT NULL DEFAULT 1,
  freeze_week           TEXT,             -- ISO week the weekly freeze was last granted
  weekly_goal_week      TEXT,             -- ISO week the weekly-goal freeze was claimed
  -- repair
  broken_streak         INTEGER NOT NULL DEFAULT 0,  -- streak value lost, 0 = nothing to repair
  broken_from_date      TEXT,             -- first missed day
  broken_to_date        TEXT,             -- last missed day
  repair_return_date    TEXT,             -- local day the user came back (repair window = that day)
  -- resurrection
  comeback_date         TEXT,             -- local day double coins/XP are active
  comeback_shown        INTEGER NOT NULL DEFAULT 0,
  pending_events        TEXT NOT NULL DEFAULT '[]',  -- one-shot UI events (freeze used, milestone...)
  invite_code           TEXT NOT NULL UNIQUE,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  created_local_date    TEXT
);

-- One row per user per local day. PRIMARY KEY makes a 2nd streak increment impossible.
CREATE TABLE IF NOT EXISTS daily_log (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,              -- user's local date
  status      TEXT NOT NULL,              -- 'completed' | 'freeze' | 'repaired'
  tasks       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);

-- Every lesson attempt, so users can revisit previous level questions.
CREATE TABLE IF NOT EXISTS lesson_attempts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track         TEXT NOT NULL,
  level         TEXT NOT NULL,
  lesson_id     TEXT NOT NULL,
  score         INTEGER NOT NULL,
  total         INTEGER NOT NULL,
  answers_json  TEXT NOT NULL,
  coins_earned  INTEGER NOT NULL DEFAULT 0,
  xp_earned     INTEGER NOT NULL DEFAULT 0,
  local_date    TEXT NOT NULL,
  completed_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON lesson_attempts(user_id, completed_at);

-- Per-user level progress (one row per track+level).
CREATE TABLE IF NOT EXISTS level_progress (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track        TEXT NOT NULL,
  level        TEXT NOT NULL,
  started_at   TEXT NOT NULL DEFAULT (datetime('now')),
  lessons_done INTEGER NOT NULL DEFAULT 0,
  best_scores  TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (user_id, track, level)
);

CREATE TABLE IF NOT EXISTS friendships (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_a, user_b)
);

CREATE TABLE IF NOT EXISTS badges (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge       TEXT NOT NULL,
  unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, badge)
);

CREATE TABLE IF NOT EXISTS notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  dedupe_key  TEXT,
  read        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  json        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
`);

/** Run fn inside a transaction. */
function tx(fn) {
  // With a Turso replica, writes are forwarded one by one; explicit transactions are
  // opt-in (TURSO_TRANSACTIONS=1) so the app works even where the replica can't hold one.
  if (db.mode === 'turso' && process.env.TURSO_TRANSACTIONS !== '1') return fn();
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { db, tx };
