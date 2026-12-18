'use strict';
// 저장소: DATABASE_URL 이 있으면 Postgres(배포용, 영구 저장), 없으면 로컬 SQLite(개발용).
// 두 방식 모두 같은 async 인터페이스(all/get/run/insert)를 제공합니다. SQL 은 `?` 자리표시자를 사용합니다.
const path = require('node:path');
const fs = require('node:fs');

const now = () => new Date().toISOString();
const SQLITE_DDL = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL, stance TEXT NOT NULL, team TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, text_ko TEXT, judgment TEXT, reason TEXT, summary TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS chat_session ON chat(session_id, id);
CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, team_key TEXT NOT NULL, sender TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS replies (id INTEGER PRIMARY KEY AUTOINCREMENT, note_id INTEGER NOT NULL, body TEXT NOT NULL, student_seen INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
`;
const PG_DDL = SQLITE_DDL.replace('PRAGMA journal_mode = WAL;', '').replace(/INTEGER PRIMARY KEY AUTOINCREMENT/g, 'SERIAL PRIMARY KEY');

let impl;
if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
    max: 5,
  });
  const conv = (sql) => { let i = 0; return sql.replace(/\?/g, () => '$' + (++i)); };
  // 다른 프로젝트 테이블과 겹치지 않도록 전용 스키마 사용 (세션 모드 연결 5432 필요)
  pool.on('connect', (c) => c.query('SET search_path TO greentalk'));
  const q = (sql, p = []) => pool.query(conv(sql), p);
  impl = {
    kind: 'postgres',
    ready: (async () => {
      const c = await pool.connect();
      try {
        await c.query('CREATE SCHEMA IF NOT EXISTS greentalk');
        await c.query('SET search_path TO greentalk');
        await c.query(PG_DDL);
      } finally { c.release(); }
    })(),
    all: async (sql, p) => (await q(sql, p)).rows,
    get: async (sql, p) => (await q(sql, p)).rows[0],
    run: async (sql, p) => { await q(sql, p); },
    insert: async (sql, p) => (await q(sql + ' RETURNING id', p)).rows[0].id,
  };
} else {
  const { DatabaseSync } = require('node:sqlite');
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(process.env.DB_PATH || path.join(dir, 'app.db'));
  db.exec(SQLITE_DDL);
  impl = {
    kind: 'sqlite',
    ready: Promise.resolve(),
    all: async (sql, p = []) => db.prepare(sql).all(...p),
    get: async (sql, p = []) => db.prepare(sql).get(...p),
    run: async (sql, p = []) => { db.prepare(sql).run(...p); },
    insert: async (sql, p = []) => Number(db.prepare(sql + ' RETURNING id').get(...p).id),
  };
}
module.exports = { ...impl, now };
