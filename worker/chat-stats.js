// Fierce RC chat stats: the log the chat brain keeps, and the private page Pete reads it on.
//
// What is saved (table chat_log in the D1 database "frc-chat"), one row per event:
//   q      a question a shopper typed: the time, which model answered, tokens used, and the question text
//          (first 200 characters, with emails and phone numbers masked). The text is cleared after 90 days; the counts stay.
//   r      a follow-up step of the same answer (the assistant asked for a tool result): tokens and which tools it used.
//   order  an order lookup: only whether it was found. The order number and email are never saved.
//   limit  a visitor was told "busy" because a safety cap was reached.
//   error  the AI service did not answer.
// Thumbs up / down stay in their own table (chat_feedback).
//
// Who can read it: only someone with the stats key (secret STATS_KEY, set by 3-add-stats-key.cmd). The page itself holds no data.
import { PAGE } from './chat-stats-page.js';

export const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

// List prices in US dollars per million tokens, from Anthropic's pricing page, checked 11/29/2026.
// in = input, out = output, cw = cache write (5 minute), cr = cache read. Used only for the "estimated cost" figure.
const PRICES = [
  { re: /haiku-5-5/i, in: 0.10, out: 0.50, cw: 0.125, cr: 0.01 },
  { re: /sonnet-5-5/i, in: 2, out: 10, cw: 2.50, cr: 0.10 }
];
export const PRICES_CHECKED = '11/29/2026';

// Emails and phone-length numbers are masked before a question is saved.
export function mask(s, max, keepLines) {
  s = String(s == null ? '' : s).replace(keepLines ? /[\u0000-\u0009\u000b-\u001f]/g : /[\u0000-\u001f]/g, ' ').trim();
  s = s.replace(/[^\s@]+@[^\s@]+/g, '[email]');
  s = s.replace(/\+?\(?\d[\d\s().\-\/]{7,}\d/g, (m) => (m.replace(/\D/g, '').length >= 10 ? '[number]' : m));
  return s.slice(0, max || 200);
}

// A shopper's note: links removed, emails and phone numbers masked, 200 characters.
export function cleanComment(s) {
  s = String(s == null ? '' : s).replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link]').replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|info|biz|io|co|ru|cn|xyz|top|shop|site|online|club|link|ly|me|tv|us|uk|ca)\b(?:\/\S*)?/gi, '[link]');
  return mask(s, 200);
}
// Strong language is kept but marked, so the stats page can show it folded shut.
const ROUGH = /\b(f+u+c*k+\w*|f\*+k\w*|fuk\w*|sh[i1]t+\w*|b[i1]tch\w*|a+ss+hole\w*|cunt\w*|d[i1]ck(head|s)?|pussy|cock(s|sucker\w*)?|wh[o0]re\w*|slut\w*|bastard\w*|fag+(ot)?s?|n[i1]gg\w*|retard\w*|kys|kill yourself|piss off|stfu|gtfo)\b/i;
export const isRough = (s) => ROUGH.test(String(s || ''));

const KEEP_TEXT_DAYS = 90;
let ready = false;
export function _resetForTests() { ready = false; tries.clear(); }
export async function ensure(db) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS chat_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, type TEXT, model TEXT, turn INTEGER, q TEXT, tools TEXT, tin INTEGER, tout INTEGER, cread INTEGER, cwrite INTEGER, stop TEXT, ms INTEGER, note TEXT, test INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS chat_log_at ON chat_log (at)'),
    db.prepare('CREATE TABLE IF NOT EXISTS chat_feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, value TEXT, reason TEXT, kind TEXT, q TEXT, a TEXT, page TEXT)')
  ]);
  // The thumbs table was made before the "my own test" mark existed: add the column once. Nothing already saved is touched.
  try { await db.prepare('ALTER TABLE chat_feedback ADD COLUMN test INTEGER DEFAULT 0').run(); } catch (e) { }
  // The optional note after a thumbs down: fid ties the note to its thumbs down, cflag 1 = strong language (shown folded).
  for (const col of ['fid TEXT', 'comment TEXT', 'cflag INTEGER DEFAULT 0']) { try { await db.prepare('ALTER TABLE chat_feedback ADD COLUMN ' + col).run(); } catch (e) { } }
  // Every AI answer is kept with its question so Pete can read them all, thumbs or not: a = the answer text, qid ties the
  // steps of one answer to the question that started it.
  for (const col of ['a TEXT', 'qid TEXT']) { try { await db.prepare('ALTER TABLE chat_log ADD COLUMN ' + col).run(); } catch (e) { } }
  try { await db.prepare('CREATE INDEX IF NOT EXISTS chat_log_qid ON chat_log (qid)').run(); } catch (e) { }
  try {
    const cutoff = new Date(Date.now() - KEEP_TEXT_DAYS * 86400000).toISOString();
    await db.prepare("UPDATE chat_log SET q = '', a = '' WHERE (q != '' OR COALESCE(a, '') != '') AND at < ?").bind(cutoff).run();
  } catch (e) { }
  ready = true;
}

// Save one event. Never throws: the chat must keep answering even if the log cannot be written.
export async function logEvent(env, row) {
  if (!env || !env.DB) return;
  try {
    await ensure(env.DB);
    const u = row.usage || {};
    await env.DB.prepare('INSERT INTO chat_log (at, type, model, turn, q, tools, tin, tout, cread, cwrite, stop, ms, note, test, a, qid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(
      new Date().toISOString(), row.type, clip(row.model, 60), row.turn | 0, row.type === 'q' ? mask(row.q, 200) : '', clip(row.tools, 80),
      u.input_tokens | 0, u.output_tokens | 0, u.cache_read_input_tokens | 0, u.cache_creation_input_tokens | 0,
      clip(row.stop, 30), row.ms | 0, clip(row.note, 200), row.test ? 1 : 0,
      row.a ? mask(row.a, 1500, true) : '', /^[0-9a-f]{12,32}$/.test(String(row.qid || '')) ? row.qid : null
    ).run();
  } catch (e) { console.log('chat_log save failed'); }
}

// What one AI call was: a typed question or a follow-up step, how deep into the conversation, and which tools came back.
export function describeCall(messages) {
  const last = messages[messages.length - 1];
  const typed = typeof last.content === 'string' || (Array.isArray(last.content) && last.content.every((b) => b.type === 'text'));
  let turn = 0, q = '', tools = '';
  for (const m of messages) {
    if (m.role !== 'user') continue;
    if (typeof m.content === 'string') { turn++; q = m.content; }
    else if (m.content.every((b) => b.type === 'text')) { turn++; q = m.content.map((b) => b.text).join(' '); }
  }
  if (!typed) {
    const prev = messages[messages.length - 2];
    if (prev && Array.isArray(prev.content)) tools = prev.content.filter((b) => b.type === 'tool_use').map((b) => b.name).join(',');
  }
  return { type: typed ? 'q' : 'r', turn, q: typed ? q : '', tools };
}

// ---------------- the private page ----------------

const tries = new Map();
function tooManyTries(ip) {
  const k = new Date().toISOString().slice(0, 13) + ip;
  if (tries.size > 5000) tries.clear();
  const n = tries.get(k) || 0;
  if (n >= 8) return true;
  tries.set(k, n + 1);
  return false;
}
function clearTries(ip) { tries.delete(new Date().toISOString().slice(0, 13) + ip); }

async function sameKey(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}

const SECURE = {
  'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY'
};
const json = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json' }, SECURE) });

function priceFor(model) { return PRICES.find((p) => p.re.test(model || '')) || null; }
function costOf(model, r) {
  const p = priceFor(model);
  if (!p) return null;
  return ((r.tin || 0) * p.in + (r.tout || 0) * p.out + (r.cwrite || 0) * p.cw + (r.cread || 0) * p.cr) / 1e6;
}

async function statsData(env, body) {
  const db = env.DB;
  await ensure(db);
  const range = ['today', '7', '30', '90'].includes(String(body.range)) ? String(body.range) : '7';
  const tzMin = Math.max(-840, Math.min(840, parseInt(body.tz, 10) || 0));        // minutes to ADD to UTC to get the reader's clock
  const mod = (tzMin >= 0 ? '+' : '') + tzMin + ' minutes';
  let since = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(String(body.since)) ? String(body.since) : '';
  const oldest = new Date(Date.now() - 91 * 86400000).toISOString();
  if (!since) since = new Date(Date.now() - 7 * 86400000).toISOString();
  if (since < oldest) since = oldest;
  const who = body.who === 'tests' ? ' AND COALESCE(test, 0) = 1' : body.who === 'all' ? '' : ' AND COALESCE(test, 0) = 0';
  const bucket = range === 'today' ? "strftime('%Y-%m-%d %H', at, ?2)" : 'date(at, ?2)';
  const W = ' WHERE at >= ?1' + who;
  const q = (sql, ...binds) => db.prepare(sql).bind(...binds);
  const res = await db.batch([
    q('SELECT type, model, COUNT(*) AS n, SUM(tin) AS tin, SUM(tout) AS tout, SUM(cread) AS cread, SUM(cwrite) AS cwrite, SUM(CASE WHEN type = \'q\' AND turn <= 1 THEN 1 ELSE 0 END) AS convos FROM chat_log' + W + ' GROUP BY type, model', since),
    q('SELECT ' + bucket + ' AS b, model, COUNT(*) AS n FROM chat_log' + W + " AND type = 'q' GROUP BY b, model", since, mod),
    q('SELECT ' + bucket + ' AS b, value, COUNT(*) AS n FROM chat_feedback' + W + ' GROUP BY b, value', since, mod),
    q('SELECT reason, COUNT(*) AS n FROM chat_feedback' + W + " AND value = 'down' GROUP BY reason", since),
    q('SELECT kind, value, COUNT(*) AS n FROM chat_feedback' + W + ' GROUP BY kind, value', since),
    q("SELECT at, reason, kind, q, a, page, COALESCE(test, 0) AS test, COALESCE(comment, '') AS comment, COALESCE(cflag, 0) AS cflag FROM chat_feedback" + W + " AND value = 'down' ORDER BY at DESC LIMIT 100", since),
    q('SELECT at, kind, q, a, page, COALESCE(test, 0) AS test FROM chat_feedback' + W + " AND value = 'up' ORDER BY at DESC LIMIT 50", since),
    // Each typed question with the answer that ended it (the answer sits on the last step that shares the question's qid).
    q("SELECT l.at, l.model, l.turn, l.q, COALESCE(l.test, 0) AS test, COALESCE((SELECT x.a FROM chat_log x WHERE l.qid IS NOT NULL AND x.qid = l.qid AND COALESCE(x.a, '') != '' ORDER BY x.id DESC LIMIT 1), l.a, '') AS a FROM chat_log l" + W.replace(/\bat >=/, 'l.at >=').replace(/COALESCE\(test/g, 'COALESCE(l.test') + " AND l.type = 'q' ORDER BY l.at DESC LIMIT 300", since),
    q('SELECT tools, COUNT(*) AS n FROM chat_log' + W + " AND type = 'r' AND tools != '' GROUP BY tools", since),
    q('SELECT at, type, model, note FROM chat_log' + W + " AND type IN ('error', 'limit') ORDER BY at DESC LIMIT 50", since),
    q('SELECT note, COUNT(*) AS n FROM chat_log' + W + " AND type = 'order' GROUP BY note", since)
  ]);
  const rows = (i) => (res[i] && res[i].results) || [];
  const smart = env.MODEL_SMART || '', quick = env.MODEL || 'claude-haiku-5-5';
  const t = { questions: 0, quick: 0, smart: 0, convos: 0, steps: 0, errors: 0, limits: 0, tin: 0, tout: 0, cread: 0, cwrite: 0, cost: 0, unpriced: 0 };
  const models = {};
  rows(0).forEach((r) => {
    if (r.type === 'q') { t.questions += r.n; t.convos += r.convos || 0; if (smart && r.model === smart) t.smart += r.n; else t.quick += r.n; }
    if (r.type === 'q' || r.type === 'r') {
      t.steps += r.n; t.tin += r.tin || 0; t.tout += r.tout || 0; t.cread += r.cread || 0; t.cwrite += r.cwrite || 0;
      const c = costOf(r.model, r);
      if (c == null) t.unpriced += r.n; else t.cost += c;
      const m = models[r.model] || (models[r.model] = { model: r.model, questions: 0, steps: 0, tin: 0, tout: 0, cread: 0, cwrite: 0, cost: 0, priced: !!priceFor(r.model) });
      if (r.type === 'q') m.questions += r.n;
      m.steps += r.n; m.tin += r.tin || 0; m.tout += r.tout || 0; m.cread += r.cread || 0; m.cwrite += r.cwrite || 0; m.cost += c || 0;
    }
    if (r.type === 'error') t.errors += r.n;
    if (r.type === 'limit') t.limits += r.n;
  });
  const buckets = {};
  const slot = (b) => buckets[b] || (buckets[b] = { b, quick: 0, smart: 0, up: 0, down: 0 });
  rows(1).forEach((r) => { slot(r.b)[smart && r.model === smart ? 'smart' : 'quick'] += r.n; });
  let up = 0, down = 0;
  rows(2).forEach((r) => { slot(r.b)[r.value === 'up' ? 'up' : 'down'] += r.n; if (r.value === 'up') up += r.n; else down += r.n; });
  const tools = {};
  rows(8).forEach((r) => String(r.tools).split(',').forEach((name) => { if (name) tools[name] = (tools[name] || 0) + r.n; }));
  const kinds = {};
  rows(4).forEach((r) => {
    const k = /^t:/.test(r.kind) ? 'topic' : (r.kind || 'other');
    const o = kinds[k] || (kinds[k] = { kind: k, up: 0, down: 0 });
    o[r.value === 'up' ? 'up' : 'down'] += r.n;
  });
  const orders = {};
  rows(10).forEach((r) => { orders[r.note || 'other'] = r.n; });
  return {
    range, since, generated: new Date().toISOString(), who: body.who === 'tests' ? 'tests' : body.who === 'all' ? 'all' : 'customers',
    names: { quick, smart }, totals: t, up, down, models: Object.values(models),
    buckets: Object.values(buckets).sort((a, b) => (a.b < b.b ? -1 : 1)),
    reasons: rows(3), kinds: Object.values(kinds), downs: rows(5), ups: rows(6), questions: rows(7), tools, problems: rows(9), orders,
    caps: { daily: parseInt(env.DAILY_CALLS, 10) || 2500, perVisitorHourly: parseInt(env.PER_IP_HOURLY, 10) || 60 },
    pricesChecked: PRICES_CHECKED, keepTextDays: KEEP_TEXT_DAYS
  };
}

// GET /stats       the page (no data in it)
// POST /stats/data the numbers, only with the stats key
export async function handleStats(req, env, path) {
  if (req.method === 'GET' && path.endsWith('/stats')) {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    return new Response(PAGE.replace(/__NONCE__/g, nonce), {
      status: 200,
      headers: Object.assign({
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
      }, SECURE)
    });
  }
  if (req.method !== 'POST' || !path.endsWith('/stats/data')) return json({ error: 'not found' }, 404);
  // The page is served from this same address, so a request from any other website is refused.
  const origin = req.headers.get('Origin');
  if (origin && origin !== new URL(req.url).origin) return json({ error: 'not allowed' }, 403);
  const want = String(env.STATS_KEY || '');
  if (want.length < 16) return json({ error: 'no_key' }, 503);
  if (!env.DB) return json({ error: 'no_db' }, 503);
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  if (tooManyTries(ip)) return json({ error: 'slow_down' }, 429);
  const text = await req.text();
  if (text.length > 2000) return json({ error: 'bad request' }, 400);
  let body;
  try { body = JSON.parse(text) || {}; } catch (e) { return json({ error: 'bad request' }, 400); }
  if (!(await sameKey(String(body.key || ''), want))) return json({ error: 'wrong_key' }, 401);
  clearTries(ip);
  try { return json(await statsData(env, body)); } catch (e) { console.log('stats_error ' + clip(e && e.message, 200)); return json({ error: 'failed' }, 500); }
}
