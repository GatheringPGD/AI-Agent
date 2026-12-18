'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* .env 없음 */ }

const db = require('./lib/db');
const { debateTurn, provider } = require('./lib/llm');
const { scriptFeedback } = require('./lib/feedback');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'teacher1234';
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('greentalk:' + ADMIN_PASSWORD).digest('hex');
const TEAMS = {
  'env-A': '환경 보호 추구 기업 A팀',
  'env-B': '환경 보호 추구 기업 B팀',
  'profit-A': '이윤 추구 기업 A팀',
  'profit-B': '이윤 추구 기업 B팀',
};
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const adminToken = () => crypto.createHmac('sha256', SECRET).update('admin').digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const isAdmin = (req) => safeEq(req.headers['x-admin-token'] || '', adminToken());
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const utc = (s) => s;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 200_000) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch { reject(new Error('bad json')); } });
  });
}
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };

const getSession = (id) => db.get('SELECT * FROM sessions WHERE id = ?', [id]);

function unpackRubric(row) {
  if (!row.reason || row.reason[0] !== '{') return row;
  try { const j = JSON.parse(row.reason); return { ...row, reason: j.fb || '', scores: j.scores, total: j.total }; } catch { return row; }
}

async function noteOut(n) {
  const rep = await db.get('SELECT * FROM replies WHERE note_id = ? ORDER BY id DESC LIMIT 1', [n.id]);
  return {
    id: n.id, team: n.team_key, sender: n.sender, title: n.title, body: n.body,
    read: !!n.is_read, createdAt: utc(n.created_at),
    replied: !!rep, reply: rep ? { body: rep.body, createdAt: utc(rep.created_at), seen: !!rep.student_seen } : null,
  };
}

async function api(req, res, url) {
  const m = req.method;
  const p = url.pathname;
  let mt;

  if (m === 'GET' && p === '/api/config') return send(res, 200, { provider: provider(), teams: TEAMS });

  if (m === 'POST' && p === '/api/session') {
    const b = await readBody(req);
    const name = clip(b.name, 20); const stance = b.stance; const team = b.team;
    if (!name || !['env', 'profit'].includes(stance) || !['A', 'B'].includes(team)) return send(res, 400, { error: '이름, 입장, 팀을 확인해 주세요.' });
    const id = crypto.randomUUID();
    await db.run('INSERT INTO sessions (id,name,stance,team,created_at) VALUES (?,?,?,?,?)', [id, name, stance, team, db.now()]);
    return send(res, 200, { id, name, stance, team });
  }

  if (m === 'GET' && (mt = p.match(/^\/api\/session\/([\w-]+)$/))) {
    const s = await getSession(mt[1]);
    if (!s) return send(res, 404, { error: 'not found' });
    const chat = (await db.all('SELECT id,role,text,text_ko AS "textKo",judgment,reason,summary FROM chat WHERE session_id = ? ORDER BY id', [s.id])).map(unpackRubric);
    return send(res, 200, { session: { id: s.id, name: s.name, stance: s.stance, team: s.team }, chat });
  }

  if (m === 'POST' && p === '/api/chat') {
    const b = await readBody(req);
    const s = await getSession(b.sessionId);
    const text = clip(b.text, 1000);
    if (!s || !text) return send(res, 400, { error: '잘못된 요청이에요.' });
    const history = await db.all('SELECT role,text FROM chat WHERE session_id = ? ORDER BY id', [s.id]);
    const r = await debateTurn(s.stance, history, text);
    const ins = 'INSERT INTO chat (session_id,role,text,text_ko,judgment,reason,summary,created_at) VALUES (?,?,?,?,?,?,?,?)';
    const sid = await db.insert(ins, [s.id, 'student', text, null, r.judgment, JSON.stringify({ fb: r.reason, scores: r.scores, total: r.total }), r.studentSummary, db.now()]);
    const aid = await db.insert(ins, [s.id, 'ai', r.reply, r.replyKo, null, null, r.aiSummary, db.now()]);
    return send(res, 200, {
      student: { id: Number(sid), role: 'student', text, judgment: r.judgment, reason: r.reason, scores: r.scores, total: r.total, summary: r.studentSummary },
      ai: { id: Number(aid), role: 'ai', text: r.reply, textKo: r.replyKo, summary: r.aiSummary },
      engine: r.engine,
    });
  }

  if (m === 'POST' && p === '/api/feedback') {
    const b = await readBody(req);
    const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 40).map((l, i) => ({ index: i, name: clip(l.name, 30), text: clip(l.text, 300) }));
    return send(res, 200, await scriptFeedback(lines));
  }

  if (m === 'POST' && p === '/api/notes') {
    const b = await readBody(req);
    const s = await getSession(b.sessionId);
    const title = clip(b.title, 80); const body = clip(b.body, 2000);
    if (!s || !title || !body) return send(res, 400, { error: '제목과 내용을 입력해 주세요.' });
    const key = `${s.stance}-${s.team}`;
    const id = await db.insert('INSERT INTO notes (session_id,team_key,sender,title,body,created_at) VALUES (?,?,?,?,?,?)', [s.id, key, clip(b.sender, 20) || s.name, title, body, db.now()]);
    return send(res, 200, { id: Number(id) });
  }

  if (m === 'GET' && p === '/api/notes') {
    const s = await getSession(url.searchParams.get('sessionId'));
    if (!s) return send(res, 404, { error: 'not found' });
    const rows = await Promise.all((await db.all('SELECT * FROM notes WHERE session_id = ? ORDER BY id DESC', [s.id])).map(noteOut));
    return send(res, 200, { notes: rows, unseenReplies: rows.filter((n) => n.reply && !n.reply.seen).length });
  }

  if (m === 'POST' && p === '/api/notes/seen') {
    const b = await readBody(req);
    const s = await getSession(b.sessionId);
    if (!s) return send(res, 404, { error: 'not found' });
    await db.run('UPDATE replies SET student_seen = 1 WHERE note_id IN (SELECT id FROM notes WHERE session_id = ?)', [s.id]);
    return send(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/admin/login') {
    const b = await readBody(req);
    if (!safeEq(b.password || '', ADMIN_PASSWORD)) return send(res, 401, { error: '비밀번호가 올바르지 않아요.' });
    return send(res, 200, { token: adminToken() });
  }

  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) return send(res, 401, { error: '관리자 인증이 필요해요.' });

    if (m === 'GET' && p === '/api/admin/overview') {
      const teams = await Promise.all(Object.entries(TEAMS).map(async ([key, label]) => {
        const [stance, team] = key.split('-');
        const members = (await db.all('SELECT name FROM sessions WHERE stance = ? AND team = ? ORDER BY created_at', [stance, team])).map((r) => r.name);
        const uniq = [...new Set(members)];
        const rows = await db.all("SELECT s.name AS name, c.judgment AS judgment, c.reason AS reason, c.id AS id FROM chat c JOIN sessions s ON s.id = c.session_id WHERE s.stance = ? AND s.team = ? AND c.role = 'student' AND c.judgment IS NOT NULL ORDER BY c.id", [stance, team]);
        const latest = {};
        for (const r of rows) latest[r.name] = unpackRubric(r);
        const rubric = Object.entries(latest).filter(([, r]) => r.scores).map(([name, r]) => ({ name, judgment: r.judgment, total: r.total, scores: r.scores }));
        const c = await db.get('SELECT CAST(COUNT(*) AS INTEGER) AS total, CAST(COALESCE(SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM replies r WHERE r.note_id = notes.id) THEN 1 ELSE 0 END),0) AS INTEGER) AS pending, CAST(COALESCE(SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END),0) AS INTEGER) AS unread FROM notes WHERE team_key = ?', [key]);
        return { key, label, stance, members: uniq, rubric, total: c.total || 0, pending: c.pending || 0, unread: c.unread || 0 };
      }));
      return send(res, 200, { teams, pending: teams.reduce((a, t) => a + t.pending, 0) });
    }

    if (m === 'GET' && p === '/api/admin/notes') {
      const team = url.searchParams.get('team');
      const rows = team && TEAMS[team]
        ? await db.all('SELECT * FROM notes WHERE team_key = ? ORDER BY id DESC', [team])
        : await db.all('SELECT * FROM notes ORDER BY id DESC');
      return send(res, 200, { notes: await Promise.all(rows.map(noteOut)) });
    }

    if (m === 'POST' && (mt = p.match(/^\/api\/admin\/notes\/(\d+)\/read$/))) {
      await db.run('UPDATE notes SET is_read = 1 WHERE id = ?', [Number(mt[1])]);
      return send(res, 200, { ok: true });
    }

    if (m === 'POST' && (mt = p.match(/^\/api\/admin\/notes\/(\d+)\/reply$/))) {
      const b = await readBody(req);
      const body = clip(b.body, 2000);
      const n = await db.get('SELECT id FROM notes WHERE id = ?', [Number(mt[1])]);
      if (!n || !body) return send(res, 400, { error: '답장 내용을 입력해 주세요.' });
      await db.run('INSERT INTO replies (note_id, body, created_at) VALUES (?,?,?)', [n.id, body, db.now()]);
      await db.run('UPDATE notes SET is_read = 1 WHERE id = ?', [n.id]);
      return send(res, 200, { ok: true });
    }
  }
  return send(res, 404, { error: 'not found' });
}

function serveStatic(req, res, url) {
  let f = decodeURIComponent(url.pathname);
  if (f === '/' || f === '') f = '/index.html';
  const full = path.normalize(path.join(PUBLIC, f));
  if (!full.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    await db.ready;
    if (url.pathname === '/healthz') return send(res, 200, { ok: true, db: db.kind });
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: '서버 오류가 발생했어요.' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`그린톡 실행 중: http://localhost:${PORT}  (AI: ${provider()})`));
}
module.exports = server;
