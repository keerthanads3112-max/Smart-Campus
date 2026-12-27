import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

export function createDatabase(databasePath) {
  mkdirSync(path.dirname(databasePath), {recursive: true});
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'admin')),
      name TEXT NOT NULL,
      usn TEXT UNIQUE,
      department TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES accounts(id),
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High')),
      status TEXT NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'In Progress', 'Resolved')),
      admin_response TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      status_updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS complaint_updates (
      id INTEGER PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      admin_id INTEGER NOT NULL REFERENCES accounts(id),
      status TEXT NOT NULL CHECK (status IN ('Pending', 'In Progress', 'Resolved')),
      response TEXT NOT NULL DEFAULT '',
      evidence_filename TEXT NOT NULL,
      evidence_type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS complaint_sequence (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS complaints_student_id_idx ON complaints(student_id);
    CREATE INDEX IF NOT EXISTS complaint_updates_complaint_id_idx ON complaint_updates(complaint_id);
    CREATE INDEX IF NOT EXISTS sessions_expiration_idx ON sessions(expires_at);
  `);

  const migrations = [
    {
      version: 1,
      sql: `
        CREATE TABLE IF NOT EXISTS notifications (
          id INTEGER PRIMARY KEY,
          student_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
          complaint_id TEXT REFERENCES complaints(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          read_at TEXT
        );
        CREATE INDEX IF NOT EXISTS notifications_student_created_idx
          ON notifications(student_id, created_at DESC);
      `,
    },
    {
      version: 2,
      sql: `
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
          token_hash TEXT PRIMARY KEY,
          account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE INDEX IF NOT EXISTS password_reset_account_idx
          ON password_reset_tokens(account_id);
      `,
    },
  ];

  const appliedVersions = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((row) => row.version),
  );
  for (const migration of migrations) {
    if (appliedVersions.has(migration.version)) continue;
    runTransaction(db, () => {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(migration.version);
    });
  }

  return db;
}

export function runTransaction(db, callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createSessionStore(db, session) {
  return new (class extends session.Store {
    get(sid, callback) {
      try {
        const row = db.prepare('SELECT data FROM sessions WHERE sid = ? AND expires_at > ?').get(sid, Date.now());
        callback(null, row ? JSON.parse(row.data) : null);
      } catch (error) {
        callback(error);
      }
    }

    set(sid, value, callback = () => {}) {
      try {
        const expiresAt = value.cookie?.expires ? new Date(value.cookie.expires).getTime() : Date.now() + 28_800_000;
        db.prepare(`
          INSERT INTO sessions (sid, expires_at, data) VALUES (?, ?, ?)
          ON CONFLICT(sid) DO UPDATE SET expires_at = excluded.expires_at, data = excluded.data
        `).run(sid, expiresAt, JSON.stringify(value));
        callback(null);
      } catch (error) {
        callback(error);
      }
    }

    touch(sid, value, callback = () => {}) {
      try {
        const expiresAt = value.cookie?.expires ? new Date(value.cookie.expires).getTime() : Date.now() + 28_800_000;
        db.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(expiresAt, sid);
        callback(null);
      } catch (error) {
        callback(error);
      }
    }

    destroy(sid, callback = () => {}) {
      try {
        db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        callback(null);
      } catch (error) {
        callback(error);
      }
    }
  })();
}
