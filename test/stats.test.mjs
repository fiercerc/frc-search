// Checks for the chat log and the private Chat Stats page. Run: node test/stats.test.mjs
import worker from '../worker/chat-worker.js';
import { mask, describeCall, _resetForTests } from '../worker/chat-stats.js';
import { PAGE } from '../worker/chat-stats-page.js';
import { fakeD1 } from './fake-d1.mjs';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.error('FAIL: ' + m); } };
const ORIGIN = 'https://www.fiercercsolutions.com';
const KEY = 'test-key-not-a-real-one-0001';
const quiet = console.log; console.log = () => { };
const ai = (usage, extra) => new Response(JSON.stringify(Object.assign({ content: [{ type: 'text', text: 'hi' }], stop_reason: 'end_turn', usage }, extra)), { status: 200 });
globalThis.fetch = async () => ai({ input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 4000, cache_creation_input_tokens: 0 });

const DB = fakeD1();
const env = { ANTHROPIC_API_KEY: 'k', DB, MODEL_SMART: 'claude-sonnet-5-5', STATS_KEY: KEY };
const jobs = [];
const ctx = { waitUntil: (p) => jobs.push(p) };
const settle = async () => { await Promise.all(jobs.splice(0)); };
const send = (path, body, e = env, ip = '9.9.9.1', origin = ORIGIN) =>
  worker.fetch(new Request('https://w.example' + path, { method: 'POST', headers: { Origin: origin, 'content-type': 'application/json', 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), e, ctx);
const stats = (body, e = env, ip = '8.8.8.1', origin = 'https://w.example') =>
  worker.fetch(new Request('https://w.example/stats/data', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', 'CF-Connecting-IP': ip }, origin ? { Origin: origin } : {}), body: JSON.stringify(body) }), e, ctx);

// ---- masking and call description ----
ok(mask('email me at pat@example.com or 708-555-0142 about TKR9305 and HB 204575') === 'email me at [email] or [number] about TKR9305 and HB 204575', 'mask: emails and phone numbers go, part numbers stay');
ok(mask('x'.repeat(500)).length === 200, 'mask: question text is cut to 200 characters');
let dc = describeCall([{ role: 'user', content: 'first' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'second' }]);
ok(dc.type === 'q' && dc.turn === 2 && dc.q === 'second', 'a typed message is a question, and the turn number counts typed messages');
dc = describeCall([{ role: 'user', content: 'arms' }, { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'kit_parts', input: {} }, { type: 'tool_use', id: 'u', name: 'kit_docs', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: '{}' }] }]);
ok(dc.type === 'r' && dc.turn === 1 && dc.q === '' && dc.tools === 'kit_parts,kit_docs', 'a tool result is a follow-up step: no question text, the tools are named');

// ---- what gets logged ----
await send('/chat', { messages: [{ role: 'user', content: 'what part is the front arm, my email is pat@example.com' }] }); await settle();
await send('/chat', { messages: [{ role: 'user', content: 'what shock oil for my b7 on carpet' }], test: true }); await settle();
await send('/chat', { messages: [{ role: 'user', content: 'arms' }, { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'search_parts', input: { query: 'arms' } }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] }] }); await settle();
let log = DB.rows('SELECT * FROM chat_log ORDER BY id');
ok(log.length === 3 && log[0].type === 'q' && log[0].model === 'claude-haiku-5-5' && log[0].tin === 1000 && log[0].tout === 200 && log[0].cread === 4000 && log[0].turn === 1 && log[0].test === 0, 'a question is logged with its model, tokens and turn');
ok(log[0].q === 'what part is the front arm, my email is [email]', 'the saved question has the email masked');
ok(log[1].model === 'claude-sonnet-5-5' && log[1].test === 1, 'a setup question from the owner’s browser is logged under the stronger model and marked as a test');
ok(log[2].type === 'r' && log[2].q === '' && log[2].tools === 'search_parts', 'a follow-up step is logged with the tool used and no question text');
ok(!Object.keys(log[0]).some((k) => /ip/i.test(k)) && !JSON.stringify(log).includes('9.9.9.1'), 'no IP address is kept');

// errors and limits
globalThis.fetch = async () => new Response(JSON.stringify({ error: { type: 'overloaded_error', message: 'Overloaded' } }), { status: 529 });
let r = await send('/chat', { messages: [{ role: 'user', content: 'hello' }] }); await settle();
ok(r.status === 502 && DB.rows("SELECT * FROM chat_log WHERE type = 'error'").length === 1 && /529 overloaded_error/.test(DB.rows("SELECT note FROM chat_log WHERE type = 'error'")[0].note), 'an AI error is logged as a problem, not as a question');
globalThis.fetch = async () => ai({ input_tokens: 10, output_tokens: 5 });
const tight = Object.assign({}, env, { PER_IP_HOURLY: '1' });
await send('/chat', { messages: [{ role: 'user', content: 'one' }] }, tight, '9.9.9.7'); await settle();
r = await send('/chat', { messages: [{ role: 'user', content: 'two' }] }, tight, '9.9.9.7'); await settle();
ok(r.status === 429 && DB.rows("SELECT * FROM chat_log WHERE type = 'limit'").length === 1, 'a visitor turned away by a safety cap is logged');

// streaming answers are logged when the stream ends, with the input and output tokens together
{
  const sse = (evs) => new Response(evs.map((e) => 'event: ' + e.type + '\ndata: ' + JSON.stringify(e) + '\n\n').join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  globalThis.fetch = async () => sse([
    { type: 'message_start', message: { usage: { input_tokens: 70, cache_read_input_tokens: 900 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Yes.' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 33 } },
    { type: 'message_stop' }]);
  const rr = await send('/chat', { messages: [{ role: 'user', content: 'streamed question' }], stream: true }, env, '9.9.9.8');
  const last = (await rr.text()).split('\n\n').filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, ''))).pop();
  await settle();
  const row = DB.rows("SELECT * FROM chat_log WHERE q = 'streamed question'")[0];
  ok(row && row.tin === 70 && row.tout === 33 && row.cread === 900 && row.stop === 'end_turn', 'a streamed answer is logged with input, cached and output tokens');
  ok(last.done && last.done.usage.input_tokens === 70 && last.done.usage.output_tokens === 33, 'the chat window still gets the whole usage record');
  globalThis.fetch = async () => sse([{ type: 'message_start', message: { usage: { input_tokens: 5 } } }, { type: 'error', error: {} }]);
  await (await send('/chat', { messages: [{ role: 'user', content: 'broken stream' }], stream: true }, env, '9.9.9.8')).text(); await settle();
  ok(DB.rows("SELECT * FROM chat_log WHERE q = 'broken stream'").length === 0 && DB.rows("SELECT * FROM chat_log WHERE type = 'error' AND note LIKE '%stream%'").length === 1, 'an unreadable stream is a problem row, so the retry is the only question counted');
}

// order lookups: counted, never the order number or the email
{
  const ORDERS = { fetch: async (u, init) => new Response(JSON.stringify(JSON.parse(init.body).order === 'FRC23579' ? { found: true, status: 'Shipped' } : { found: false }), { status: 200 }) };
  const e2 = Object.assign({}, env, { ORDERS });
  await send('/order', { order: 'FRC23579', email: 'pat@example.com' }, e2); await settle();
  await send('/order', { order: 'FRC99999', email: 'sam@example.com', test: true }, e2); await settle();
  const o = DB.rows("SELECT * FROM chat_log WHERE type = 'order' ORDER BY id");
  ok(o.length === 2 && o[0].note === 'found' && o[1].note === 'not_found' && o[1].test === 1, 'order lookups are counted as found or not found');
  const all = JSON.stringify(DB.rows('SELECT * FROM chat_log'));
  ok(!/23579|99999|pat@|sam@/.test(all), 'the order number and email never reach the log');
}

// thumbs
await send('/feedback', { value: 'down', reason: 'wrong_part', kind: 'ai', q: 'arm for mt48, call 708 555 0142', a: 'TKR5286', page: '/help-and-faq.html' });
await send('/feedback', { value: 'up', kind: 't:returns', q: 'returns', a: 'ok', test: true }, env, '9.9.9.2');
let fbRows = DB.rows('SELECT * FROM chat_feedback ORDER BY id');
ok(fbRows.length === 2 && fbRows[0].q === 'arm for mt48, call [number]' && fbRows[0].test === 0 && fbRows[1].test === 1, 'thumbs are saved with phone numbers masked and the owner’s own marked as tests');

// ---- the page ----
r = await worker.fetch(new Request('https://w.example/stats'), env, ctx);
let html = await r.text();
const csp = r.headers.get('content-security-policy') || '';
const nonce = (csp.match(/'nonce-([0-9a-f]{32})'/) || [])[1];
ok(r.status === 200 && /text\/html/.test(r.headers.get('content-type')) && nonce && html.includes('<script nonce="' + nonce + '">') && !html.includes('__NONCE__'), 'the page is served with a one-time script nonce');
ok(/default-src 'none'/.test(csp) && /frame-ancestors 'none'/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp) && /noindex/.test(r.headers.get('x-robots-tag')) && r.headers.get('cache-control') === 'no-store' && !r.headers.get('access-control-allow-origin'), 'the page is locked down: strict content policy, no indexing, no caching, no cross-site access');
ok(!html.includes(KEY) && !/what shock oil|front arm/.test(html), 'the page itself holds no key and no data');
ok(!PAGE.includes('`') && !PAGE.includes('${'), 'the page source is safe to keep inside a template string');
const r2 = await worker.fetch(new Request('https://w.example/stats'), env, ctx);
ok(!(r2.headers.get('content-security-policy') || '').includes(nonce), 'every page load gets a new nonce');

// ---- the numbers: who may read them ----
ok((await stats({ key: KEY }, Object.assign({}, env, { STATS_KEY: undefined }))).status === 503, 'no stats key set: nothing is served');
ok((await stats({ key: 'short' }, Object.assign({}, env, { STATS_KEY: 'short' }))).status === 503, 'a stats key shorter than 16 characters is treated as not set');
r = await stats({ key: 'wrong-key-wrong-key-wrong' });
ok(r.status === 401 && (await r.json()).error === 'wrong_key' && !r.headers.get('access-control-allow-origin'), 'a wrong key is refused');
ok((await stats({})).status === 401, 'no key is refused');
ok((await stats({ key: KEY }, env, '8.8.8.2', 'https://evil.example')).status === 403, 'another website cannot ask for the numbers, even with the key');
ok((await worker.fetch(new Request('https://w.example/stats/data'), env, ctx)).status === 404, 'the numbers are never served to a plain GET');
const codes = []; for (let i = 0; i < 10; i++) codes.push((await stats({ key: 'guess-number-' + i + '-xxxxxxxx' }, env, '8.8.8.3')).status);
ok(codes.slice(0, 8).every((c) => c === 401) && codes[8] === 429 && codes[9] === 429, 'guessing is cut off after 8 tries an hour');
ok((await stats({ key: KEY }, env, '8.8.8.3')).status === 429, 'and stays cut off even for the right key from that address');

// ---- the numbers themselves ----
const since = new Date(Date.now() - 86400000).toISOString().replace(/\.\d+Z$/, 'Z');
r = await stats({ key: KEY, range: '7', who: 'all', since, tz: -360 });
let d = await r.json();
ok(r.status === 200 && d.totals.questions === 4 && d.totals.smart === 1 && d.totals.quick === 3 && d.totals.convos === 4 && d.totals.steps === 5, 'totals: questions, by model, conversations, AI calls');
ok(d.totals.errors === 2 && d.totals.limits === 1 && d.orders.found === 1 && d.orders.not_found === 1, 'totals: problems and order lookups');
ok(d.up === 1 && d.down === 1 && d.reasons.length === 1 && d.reasons[0].reason === 'wrong_part' && d.downs[0].q === 'arm for mt48, call [number]' && d.ups.length === 1, 'thumbs: counts, reasons and the rated answers');
ok(d.kinds.find((k) => k.kind === 'topic').up === 1 && d.kinds.find((k) => k.kind === 'ai').down === 1, 'ratings are grouped by kind of answer (all quick-answer buttons together)');
ok(d.tools.search_parts === 1 && d.questions.length === 4 && d.questions[0].q === 'streamed question', 'lookups are counted and questions come newest first');
ok(d.buckets.length >= 1 && d.buckets.reduce((s, b) => s + b.quick + b.smart, 0) === 4 && d.buckets.reduce((s, b) => s + b.up + b.down, 0) === 2 && /^\d{4}-\d\d-\d\d$/.test(d.buckets[0].b), 'per-day buckets add up');
// cost: haiku rows = 3 q + 1 r. (1000 in + 200 out + 4000 cached) x2 [first q and the r], one (10 in, 5 out), one stream (70 in, 33 out, 900 cached); sonnet 1 q (1000, 200, 4000 cached)
const haiku = (2 * (1000 * 0.10 + 200 * 0.50 + 4000 * 0.01) + (10 * 0.10 + 5 * 0.50) + (70 * 0.10 + 33 * 0.50 + 900 * 0.01)) / 1e6;
const sonnet = (1000 * 2 + 200 * 10 + 4000 * 0.10) / 1e6;
ok(Math.abs(d.totals.cost - (haiku + sonnet)) < 1e-9 && d.totals.unpriced === 0 && d.models.length === 2 && d.pricesChecked, 'estimated cost uses the list prices for each model, cached tokens included');
d = await (await stats({ key: KEY, range: '7', who: 'customers', since, tz: -360 })).json();
ok(d.totals.questions === 3 && d.totals.smart === 0 && d.up === 0 && d.down === 1 && d.orders.not_found === undefined, 'customers only: the owner’s own tests are left out');
d = await (await stats({ key: KEY, range: '7', who: 'tests', since, tz: -360 })).json();
ok(d.totals.questions === 1 && d.up === 1 && d.down === 0 && d.questions[0].test === 1, 'my tests only: just the owner’s');
d = await (await stats({ key: KEY, range: 'today', who: 'all', since, tz: -360 })).json();
ok(d.range === 'today' && /^\d{4}-\d\d-\d\d \d\d$/.test(d.buckets[0].b), 'today is grouped by the hour');
d = await (await stats({ key: KEY, range: 'nonsense', who: 'x', since: "'; DROP TABLE chat_log; --", tz: 'abc' })).json();
ok(d.range === '7' && d.who === 'customers' && DB.rows('SELECT COUNT(*) AS n FROM chat_log')[0].n > 0, 'odd inputs fall back to safe defaults');
d = await (await stats({ key: KEY, range: '90', since: '2001-01-01T00:00:00Z' })).json();
ok(d.since > '2026-01-01' || new Date(d.since).getTime() > Date.now() - 92 * 86400000, 'the page never reaches back more than about 90 days');

// ---- the optional note after a thumbs down ----
{
  _resetForTests();
  const DB3 = fakeD1(), e3 = Object.assign({}, env, { DB: DB3 });
  const fid = 'a1b2c3d4e5f60718293a';
  let rr = await send('/feedback', { value: 'down', reason: 'wrong_part', kind: 'ai', q: 'arm for mt410', a: 'TKR5286', fid }, e3, '6.6.6.1');
  ok((await rr.json()).comments === true, 'notes: the thumbs-down reply says this Worker takes a note');
  ok((await (await send('/feedback', { value: 'up' }, Object.assign({}, env, { DB: undefined }), '6.6.6.9')).json()).comments === false, 'notes: no database, no note box');
  rr = await send('/feedback', { comment: 'That arm is for the 1.0 not the 2.0. see www.spam.example/buy or junk.ru, mail me pat@example.com', fid }, e3, '6.6.6.1');
  let row = DB3.rows('SELECT * FROM chat_feedback')[0];
  ok(rr.status === 200 && row.comment === 'That arm is for the 1.0 not the 2.0. see [link] or [link], mail me [email]' && row.cflag === 0 && row.reason === 'wrong_part', 'notes: saved on its thumbs down with links removed and the email masked');
  await send('/feedback', { comment: 'second try', fid }, e3, '6.6.6.1');
  ok(DB3.rows('SELECT comment FROM chat_feedback')[0].comment.startsWith('That arm') && DB3.rows('SELECT COUNT(*) AS n FROM chat_feedback')[0].n === 1, 'notes: one note per thumbs down, and a note never makes a new row');
  rr = await send('/feedback', { comment: 'nobody asked', fid: 'ffffffffffffffffffff' }, e3, '6.6.6.2');
  ok(rr.status === 200 && DB3.rows("SELECT COUNT(*) AS n FROM chat_feedback WHERE comment = 'nobody asked'")[0].n === 0, 'notes: a note with no thumbs down behind it is dropped quietly');
  const fidUp = 'b1b2c3d4e5f60718293b', fidBot = 'c1b2c3d4e5f60718293c', fidRude = 'd1b2c3d4e5f60718293d', fidOld = 'e1b2c3d4e5f60718293e';
  await send('/feedback', { value: 'up', kind: 'ai', fid: fidUp }, e3, '6.6.6.3');
  await send('/feedback', { comment: 'on a thumbs up', fid: fidUp }, e3, '6.6.6.3');
  ok(!DB3.rows('SELECT comment FROM chat_feedback WHERE fid = ?', fidUp)[0].comment, 'notes: only a thumbs down takes a note');
  await send('/feedback', { value: 'down', reason: 'other', fid: fidBot }, e3, '6.6.6.4');
  await send('/feedback', { comment: 'buy followers', fid: fidBot, hp: 'http://x' }, e3, '6.6.6.4');
  ok(!DB3.rows('SELECT comment FROM chat_feedback WHERE fid = ?', fidBot)[0].comment, 'notes: the hidden trap box drops a bot');
  await send('/feedback', { value: 'down', reason: 'other', fid: fidRude }, e3, '6.6.6.5');
  await send('/feedback', { comment: 'this bot is fucking useless', fid: fidRude }, e3, '6.6.6.5');
  row = DB3.rows('SELECT * FROM chat_feedback WHERE fid = ?', fidRude)[0];
  ok(row.comment === 'this bot is fucking useless' && row.cflag === 1, 'notes: strong language is kept but flagged so it shows folded');
  DB3.raw.prepare("INSERT INTO chat_feedback (at, value, reason, kind, q, a, page, test, fid) VALUES (?, 'down', 'other', 'ai', 'q', 'a', '', 0, ?)").run(new Date(Date.now() - 2 * 3600000).toISOString(), fidOld);
  await send('/feedback', { comment: 'two hours late', fid: fidOld }, e3, '6.6.6.6');
  ok(!DB3.rows('SELECT comment FROM chat_feedback WHERE fid = ?', fidOld)[0].comment, 'notes: a note more than an hour after the thumbs down is not taken');
  await send('/feedback', { comment: 'x'.repeat(500), fid: 'not-a-real-fid' }, e3, '6.6.6.6');
  const codes2 = []; for (let i = 0; i < 7; i++) codes2.push((await send('/feedback', { comment: 'again ' + i, fid: 'ffffffffffffffffffff' }, e3, '6.6.6.7')).status);
  ok(codes2.slice(0, 5).every((c) => c === 200) && codes2[5] === 429 && codes2[6] === 429, 'notes: five an hour per visitor');
  _resetForTests();
  const dd = await (await stats({ key: KEY, range: '7', who: 'all', since: new Date(Date.now() - 86400000).toISOString().replace(/\.\d+Z$/, 'Z') }, e3, '8.8.7.1')).json();
  const withNote = dd.downs.find((x) => x.comment.startsWith('That arm')), rude = dd.downs.find((x) => x.cflag === 1);
  ok(withNote && withNote.cflag === 0 && rude && rude.comment === 'this bot is fucking useless' && dd.downs.some((x) => x.comment === ''), 'notes: the stats numbers carry each note and its language flag');
  ok(/data-note/.test(PAGE) && /note hidden: language/.test(PAGE), 'notes: the stats page folds flagged notes');
}

// ---- every answer is kept with its question ----
{
  _resetForTests();
  const DB4 = fakeD1(), e4 = Object.assign({}, env, { DB: DB4 });
  const qid = '0123456789abcdef';
  globalThis.fetch = async () => ai({ input_tokens: 5, output_tokens: 5 }, { content: [{ type: 'tool_use', id: 't1', name: 'kit_parts', input: { kit: 'MT410 2.0' } }], stop_reason: 'tool_use' });
  await send('/chat', { messages: [{ role: 'user', content: 'front arms for my MT410 2.0' }], qid }, e4, '5.5.5.1'); await settle();
  globalThis.fetch = async () => ai({ input_tokens: 5, output_tokens: 9 }, { content: [{ type: 'text', text: 'The front arms are TKR9516.\nIn stock, $15.49. Call 708 555 0142 [[show: TKR9516]]' }], stop_reason: 'end_turn' });
  await send('/chat', { messages: [{ role: 'user', content: 'front arms for my MT410 2.0' }, { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'kit_parts', input: { kit: 'MT410 2.0' } }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] }], qid }, e4, '5.5.5.1'); await settle();
  let rows = DB4.rows('SELECT type, q, a, qid, stop FROM chat_log ORDER BY id');
  ok(rows.length === 2 && rows[0].type === 'q' && rows[0].a === '' && rows[0].qid === qid && rows[1].type === 'r' && rows[1].qid === qid, 'answers: a step that only asks for a tool saves no answer text, and both steps carry the question id');
  ok(rows[1].a === 'The front arms are TKR9516.\nIn stock, $15.49. Call [number] [[show: TKR9516]]', 'answers: the finishing step saves the answer, line breaks kept and phone numbers masked');
  globalThis.fetch = async () => ai({ input_tokens: 5, output_tokens: 5 }, { content: [{ type: 'text', text: 'We ship to Canada from $8.99.' }], stop_reason: 'end_turn' });
  await send('/chat', { messages: [{ role: 'user', content: 'do you ship to canada' }], qid: 'not-hex!' }, e4, '5.5.5.2'); await settle();
  rows = DB4.rows("SELECT q, a, qid FROM chat_log WHERE q = 'do you ship to canada'");
  ok(rows[0].a === 'We ship to Canada from $8.99.' && rows[0].qid === null, 'answers: a one-step answer is saved on the question itself, and a bad question id is ignored');
  {
    const sse = (evs) => new Response(evs.map((e) => 'event: ' + e.type + '\ndata: ' + JSON.stringify(e) + '\n\n').join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    globalThis.fetch = async () => sse([{ type: 'message_start', message: { usage: { input_tokens: 7 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Yes, 400 CST ' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'is in stock.' } }, { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 6 } }, { type: 'message_stop' }]);
    await (await send('/chat', { messages: [{ role: 'user', content: 'streamed oil question' }], stream: true, qid: 'fedcba9876543210' }, e4, '5.5.5.3')).text(); await settle();
    ok(DB4.rows("SELECT a FROM chat_log WHERE q = 'streamed oil question'")[0].a === 'Yes, 400 CST is in stock.', 'answers: a streamed answer is saved whole');
  }
  _resetForTests();
  const d4 = await (await stats({ key: KEY, range: '7', who: 'all', since: new Date(Date.now() - 86400000).toISOString().replace(/\.\d+Z$/, 'Z') }, e4, '8.8.6.1')).json();
  const byQ = (t) => d4.questions.find((x) => x.q === t);
  ok(d4.questions.length === 3 && /^The front arms are TKR9516/.test(byQ('front arms for my MT410 2.0').a) && byQ('do you ship to canada').a === 'We ship to Canada from $8.99.' && byQ('streamed oil question').a === 'Yes, 400 CST is in stock.', 'answers: the stats numbers pair every question with its answer');
  DB4.raw.prepare("INSERT INTO chat_log (at, type, model, turn, q, a, qid) VALUES (?, 'q', 'claude-haiku-5-5', 1, 'old q', 'old answer', 'aaaaaaaaaaaaaaaa')").run(new Date(Date.now() - 100 * 86400000).toISOString());
  _resetForTests();
  await send('/feedback', { value: 'up' }, e4, '5.5.5.4');
  const oldRow = DB4.rows("SELECT q, a FROM chat_log WHERE qid = 'aaaaaaaaaaaaaaaa'")[0];
  ok(oldRow.q === '' && oldRow.a === '', 'answers: after 90 days the answer text is cleared along with the question');
  ok(/answerHtml/.test(PAGE) && /what the assistant answered/.test(PAGE), 'answers: the stats page shows the answer under each question');
  {
    const src = PAGE.slice(PAGE.indexOf('function answerHtml'), PAGE.indexOf('function askedList'));
    const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const answerHtml = new Function('esc', src + '; return answerHtml;')(esc);
    ok(answerHtml('The arms are **TKR9516**.\n<b>x</b> [[show: TKR9516]] [[docs]]') === 'The arms are <b>TKR9516</b>.<br>&lt;b&gt;x&lt;/b&gt; <i>[showed parts: TKR9516]</i> <i>[docs button]</i>', 'answers: the bot\u2019s bold shows as bold, typed tags stay escaped, markers become plain notes');
  }
  globalThis.fetch = async () => ai({ input_tokens: 10, output_tokens: 5 });
}

// ---- housekeeping ----
DB.raw.prepare("INSERT INTO chat_log (at, type, model, turn, q) VALUES (?, 'q', 'claude-haiku-5-5', 1, 'an old question')").run(new Date(Date.now() - 100 * 86400000).toISOString());
_resetForTests();
globalThis.fetch = async () => ai({ input_tokens: 10, output_tokens: 5 });
await send('/chat', { messages: [{ role: 'user', content: 'fresh' }] }, env, '9.9.9.9'); await settle();
const old = DB.rows("SELECT * FROM chat_log WHERE at < ?", new Date(Date.now() - 95 * 86400000).toISOString());
ok(old.length === 1 && old[0].q === '' && old[0].type === 'q', 'after 90 days the question text is cleared and the count is kept');
{
  // a thumbs table made before the test mark existed keeps its rows and gains the column
  const DB2 = fakeD1();
  DB2.raw.exec("CREATE TABLE chat_feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, value TEXT, reason TEXT, kind TEXT, q TEXT, a TEXT, page TEXT); INSERT INTO chat_feedback (at, value, reason, kind, q, a, page) VALUES ('2026-11-27T19:26:13.981Z', 'down', 'other', 't:returns', 'q', 'a', '/x')");
  _resetForTests();
  await send('/feedback', { value: 'up', kind: 'ai' }, Object.assign({}, env, { DB: DB2 }), '9.9.9.3');
  const rows = DB2.rows('SELECT * FROM chat_feedback ORDER BY id');
  ok(rows.length === 2 && rows[0].reason === 'other' && rows[0].q === 'q' && rows[0].test === 0 && rows[1].value === 'up', 'an older thumbs table keeps every row when the test mark is added');
  _resetForTests();
  d = await (await stats({ key: KEY, range: '90', who: 'customers', since: '2026-11-01T00:00:00Z' }, Object.assign({}, env, { DB: DB2 }), '8.8.8.9')).json();
  ok(d.down === 1 && d.up === 1, 'older thumbs count as customer thumbs');
}
// the chat keeps answering when the log cannot be written
{
  _resetForTests();
  const broken = { prepare: () => { throw new Error('db down'); }, batch: async () => { throw new Error('db down'); } };
  globalThis.fetch = async () => ai({ input_tokens: 1, output_tokens: 1 });
  r = await send('/chat', { messages: [{ role: 'user', content: 'still works' }] }, Object.assign({}, env, { DB: broken }), '9.9.9.4'); await settle();
  ok(r.status === 200, 'a broken log never stops an answer');
  r = await stats({ key: KEY }, Object.assign({}, env, { DB: broken }), '8.8.8.8');
  ok(r.status === 500 && (await r.json()).error === 'failed', 'a broken database gives the page a plain "failed", no details');
}

console.log = quiet;
console.log(n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
