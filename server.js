// HRM CONTROL server: no external packages needed (Node 18+).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'change-me';   // set this in hosting env vars!
const DATA = path.join(__dirname, 'data.json');
const STATUSES = ['full', 'partial', 'zero', 'none'];

let db = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : { roster: [], marks: {} };

function save() {
  fs.writeFileSync(DATA + '.tmp', JSON.stringify(db));
  fs.renameSync(DATA + '.tmp', DATA);
}
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise(resolve => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { resolve({}); } });
  });
}
const isAdmin = req => req.headers['x-admin-key'] === ADMIN_KEY;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'index.html')));
  }

  if (req.method === 'GET' && url.pathname === '/api/state') {
    const admin = isAdmin(req);
    // Non-admins see statuses only; admins also see who marked and when.
    const marks = admin ? db.marks
      : Object.fromEntries(Object.entries(db.marks).map(([k, v]) => [k, { s: v.s }]));
    return send(res, 200, { roster: db.roster, marks, admin });
  }

  if (req.method === 'POST' && url.pathname === '/api/mark') {
    const b = await readBody(req);
    const idx = Number(String(b.id).slice(1));           // ids look like "p12"
    if (!(idx >= 0 && idx < db.roster.length) || !STATUSES.includes(b.s)) {
      return send(res, 400, { error: 'bad request' });
    }
    db.marks[b.id] = {
      s: b.s,
      by: String(b.by || 'Noma’lum').slice(0, 60),       // name typed by the person (self-reported)
      at: new Date().toISOString()
    };
    save();
    return send(res, 200, { ok: true });
  }

  if (req.method === 'POST' && url.pathname === '/api/add') {
    if (!isAdmin(req)) return send(res, 403, { error: 'admin only' });
    const b = await readBody(req);
    const names = String(b.names || '').split('\n')
      .map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
    db.roster.push(...names);                            // append only, so ids stay stable
    save();
    return send(res, 200, { added: names.length });
  }

  send(res, 404, { error: 'not found' });
}).listen(PORT, () => console.log('HRM CONTROL running on port ' + PORT));
