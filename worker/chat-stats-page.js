// The private Chat Stats page. It is a shell with no numbers in it: the numbers come from /stats/data and only with the stats key.
// Written without backticks or dollar-brace so it can live inside String.raw. Every piece of customer text goes through esc().
export const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Chat stats | Fierce RC Solutions</title>
<style>
:root {
  --page: #eef0f3; --surface: #ffffff; --ink: #191919; --ink2: #666666; --rule: #e7e7e7; --axis: #c2c2c2;
  --s1: #257de0; --s2: #f47230; --good: #0aac23; --bad: #dc3c3d; --bad2: #ea7d7e; --band: #0b1220; --band-ink: #ffffff; --band-ink2: #b8c2d6;
  --focus: #257de0; --tag: #f1f3f6;
  --display: Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif;
  --body: "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root { --page: #0f0f0f; --surface: #191919; --ink: #efefef; --ink2: #9c9c9c; --rule: #303030; --axis: #474747; --s1: #338ced; --s2: #e76624; --bad2: #b02f30; --band: #05080f; --tag: #262626; --focus: #6fb0f5; }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--page); color: var(--ink); font: 15px/1.5 var(--body); }
h1, h2, p, ul, ol, table { margin: 0; padding: 0; }
button, input, select { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
[hidden] { display: none !important; }
.num { font-family: var(--display); font-variant-numeric: tabular-nums; }

.band { background: var(--band); color: var(--band-ink); }
.band-in { max-width: 1200px; margin: 0 auto; padding: 14px 24px; display: flex; flex-wrap: wrap; gap: 10px 20px; align-items: center; }
.band h1 { font: 600 22px/1.2 var(--display); font-stretch: 88%; letter-spacing: .01em; margin-right: auto; }
.band h1 span { color: var(--band-ink2); font-weight: 400; }
.controls { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
.seg { display: inline-flex; border: 1px solid #33405a; border-radius: 6px; overflow: hidden; }
.seg button { background: transparent; border: 0; color: var(--band-ink2); padding: 6px 12px; cursor: pointer; }
.seg button + button { border-left: 1px solid #33405a; }
.seg button[aria-pressed="true"] { background: #ffffff; color: #0b1220; font-weight: 600; }
.band select, .band .plain { background: transparent; border: 1px solid #33405a; border-radius: 6px; color: var(--band-ink); padding: 6px 10px; cursor: pointer; }
.band select option { color: #191919; }
.band :focus-visible { outline-color: #ffffff; }

main { max-width: 1200px; margin: 0 auto; padding: 24px 24px 56px; }
.sheet { background: var(--surface); border-radius: 10px; padding: 28px; }
#app > * + *, .stack > * + * { margin-top: 16px; }
.cols { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 16px; align-items: start; }
h2 { font: 600 18px/1.3 var(--display); font-stretch: 92%; margin-bottom: 4px; }
.sub { color: var(--ink2); font-size: 14px; margin-bottom: 16px; max-width: 70ch; }
.empty { color: var(--ink2); padding: 8px 0 2px; max-width: 62ch; }

/* The one loud thing on the page: how many rated answers helped. */
.verdict { font: 600 clamp(26px, 3.4vw, 40px)/1.12 var(--display); font-stretch: 86%; max-width: 30ch; }
.split { display: flex; gap: 2px; height: 18px; margin: 20px 0 10px; }
.split i { display: block; min-width: 6px; }
.split .up { background: var(--good); border-radius: 4px 0 0 4px; }
.split .down { background: repeating-linear-gradient(135deg, var(--bad) 0 6px, var(--bad2) 6px 9px); border-radius: 0 4px 4px 0; }
.split .only { border-radius: 4px; }
.split .none { background: var(--rule); border-radius: 4px; flex: 1; }
.ends { display: flex; justify-content: space-between; gap: 16px; }
.ends span { display: inline-flex; align-items: center; gap: 8px; }
.ends svg, .why svg { width: 18px; height: 18px; flex: none; }
.ends .up svg { color: var(--good); } .ends .down svg, .why svg { color: var(--bad); }
.figs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); margin-top: 28px; border-top: 1px solid var(--rule); }
.figs div { padding: 16px 16px 0 0; }
.figs div + div { padding-left: 16px; border-left: 1px solid var(--rule); }
.figs b { display: block; font: 600 28px/1.1 var(--display); font-variant-numeric: tabular-nums; }
.figs span { display: block; margin-top: 4px; }
.figs small { display: block; color: var(--ink2); font-size: 13px; }

.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 14px; margin-bottom: 8px; align-items: center; }
.legend span { display: inline-flex; align-items: center; gap: 7px; }
.legend i { width: 10px; height: 10px; border-radius: 2px; display: block; }
.legend .linkish { margin-left: auto; }
.linkish { background: none; border: 0; padding: 0; color: var(--ink); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.plot { position: relative; }
.plot svg { display: block; width: 100%; height: auto; }
.plot text { font: 12px var(--body); fill: var(--ink2); }
.tip { position: absolute; pointer-events: none; background: var(--ink); color: var(--surface); border-radius: 6px; padding: 8px 10px; font-size: 13px; line-height: 1.45; white-space: nowrap; z-index: 2; }
.tip b { display: block; }
.tip i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 6px; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { text-align: left; padding: 8px 12px 8px 0; border-bottom: 1px solid var(--rule); vertical-align: top; }
th { color: var(--ink2); font-weight: 400; }
td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; padding-right: 0; padding-left: 12px; }

.bars { display: grid; grid-template-columns: max-content minmax(60px, 1fr) max-content; gap: 10px 12px; align-items: center; }
.bars .track { height: 12px; }
.bars .track i { display: block; height: 12px; min-width: 3px; background: var(--s1); border-radius: 0 4px 4px 0; }
.bars .v { font-variant-numeric: tabular-nums; text-align: right; }

.list { list-style: none; }
.list li { padding: 14px 0; border-top: 1px solid var(--rule); }
.list li:first-child { border-top: 0; padding-top: 4px; }
.meta { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; color: var(--ink2); font-size: 13px; }
.why { display: inline-flex; align-items: center; gap: 6px; color: var(--ink); font-weight: 600; font-size: 14px; }
.tag { background: var(--tag); border-radius: 4px; padding: 1px 7px; font-size: 12px; color: var(--ink); white-space: nowrap; }
.qa { margin-top: 6px; max-width: 86ch; overflow-wrap: anywhere; }
.qa b { font-weight: 600; }
.qa .a { color: var(--ink2); margin-top: 2px; }
.qa .note { margin-top: 6px; padding-left: 10px; border-left: 3px solid var(--s2); }
.qa .a.clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.asked li { display: grid; grid-template-columns: 9.5em minmax(0, 1fr); gap: 2px 12px; padding: 9px 0; }
.asked time { color: var(--ink2); font-size: 13px; padding-top: 2px; }
.asked p { overflow-wrap: anywhere; }
.asked .ans { grid-column: 2; margin-top: 0; }
.asked .ans i { font-style: normal; color: var(--ink2); }
.filter { width: 100%; max-width: 340px; padding: 7px 10px; border: 1px solid var(--axis); border-radius: 6px; background: var(--surface); margin-bottom: 8px; }
.more { margin-top: 12px; }
.foot { color: var(--ink2); font-size: 13px; margin-top: 14px; max-width: 80ch; }

.gate { max-width: 440px; margin: 8vh auto 0; }
.gate h2 { font-size: 26px; margin-bottom: 8px; }
.gate label { display: block; margin: 18px 0 6px; }
.gate input[type="password"] { width: 100%; padding: 10px 12px; border: 1px solid var(--axis); border-radius: 6px; background: var(--surface); }
.gate .keep { display: flex; gap: 8px; align-items: center; margin: 14px 0 18px; }
.go { background: var(--band); color: #ffffff; border: 0; border-radius: 6px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
@media (prefers-color-scheme: dark) { .go { background: #ffffff; color: #0b1220; } }
.msg { margin-top: 14px; color: var(--ink); border-left: 3px solid var(--bad); padding-left: 10px; }

@media (max-width: 860px) {
  main { padding: 16px 12px 40px; } .band-in { padding: 12px; } .sheet { padding: 18px 16px; }
  .cols { grid-template-columns: minmax(0, 1fr); }
  .figs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .figs div, .figs div + div { padding: 14px 10px 0 0; border-left: 0; }
  .asked li { grid-template-columns: minmax(0, 1fr); }
  .asked .ans { grid-column: 1; }
  .legend .linkish { margin-left: 0; }
}
</style>
</head>
<body>
<header class="band"><div class="band-in">
  <h1>Fierce RC <span>chat stats</span></h1>
  <div class="controls" id="controls" hidden>
    <div class="seg" role="group" aria-label="Time period">
      <button type="button" data-range="today">Today</button><button type="button" data-range="7">7 days</button><button type="button" data-range="30">30 days</button><button type="button" data-range="90">90 days</button>
    </div>
    <select id="who" aria-label="Whose chats to show"><option value="all">Everyone</option><option value="customers">Customers only</option><option value="tests">My tests only</option></select>
    <button type="button" class="plain" id="refresh">Refresh</button>
    <button type="button" class="plain" id="out">Sign out</button>
  </div>
</div></header>
<main>
  <section class="sheet gate" id="gate" hidden>
    <h2>Enter your stats key</h2>
    <p>This page is private. The key is the one made when you ran <b>3-add-stats-key</b>.</p>
    <form id="gateform">
      <label for="key">Stats key</label>
      <input type="password" id="key" autocomplete="current-password" required>
      <label class="keep"><input type="checkbox" id="keep"> Keep me signed in on this computer</label>
      <button class="go" type="submit">Open stats</button>
      <p class="msg" id="gatemsg" role="alert" hidden></p>
    </form>
  </section>
  <div id="app" hidden></div>
</main>
<script nonce="__NONCE__">
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(k) { try { return sessionStorage.getItem(k) || localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function put(k, v, keep) { try { sessionStorage.setItem(k, v); if (keep) localStorage.setItem(k, v); } catch (e) { } }
  function drop(k) { try { sessionStorage.removeItem(k); localStorage.removeItem(k); } catch (e) { } }
  function pref(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  var nf = new Intl.NumberFormat('en-US');
  function n(x) { return nf.format(x || 0); }
  function money(x) { return x < 0.005 && x > 0 ? 'under $0.01' : '$' + x.toFixed(2); }
  function when(iso) { var d = new Date(iso); return (d.getMonth() + 1) + '/' + d.getDate() + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  var ICON_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10.5v9M7 10.5l4-7a2 2 0 0 1 2.6 2.3L13 9.5h5a2 2 0 0 1 2 2.4l-1.2 6a2 2 0 0 1-2 1.6H7M3.5 10.5H7v9H3.5z"/></svg>';
  var ICON_DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 13.5v-9M17 13.5l-4 7a2 2 0 0 1-2.6-2.3l.6-3.7H6a2 2 0 0 1-2-2.4l1.2-6a2 2 0 0 1 2-1.6H17M20.5 13.5H17v-9h3.5z"/></svg>';
  var REASON = { wrong_part: 'Wrong part or fitment', no_answer: 'Didn\u2019t answer my question', not_found: 'Couldn\u2019t find what I need', wrong_info: 'Wrong or outdated info', unclear: 'Hard to understand', other: 'Something else', '': 'No reason picked' };
  var REASON_ORDER = ['wrong_part', 'wrong_info', 'no_answer', 'not_found', 'unclear', 'other', ''];
  var KIND = { ai: 'AI answers', topic: 'Quick-answer buttons', search: 'Part search results', noresult: 'Nothing-found replies', other: 'Other' };
  var TOOL = { search_parts: 'Searched the catalog', kit_parts: 'Checked a kit\u2019s parts list', kit_docs: 'Read a manual or setup sheet', store_policy: 'Looked up a store policy', oil_finder: 'Matched oils across brands' };
  var ORDER = { found: 'Order found', not_found: 'No match for that order number and email', unavailable: 'Could not check (order feed down)', busy: 'Turned away (too many tries)' };

  var PERIOD = { today: 'today', '7': 'in the last 7 days', '30': 'in the last 30 days', '90': 'in the last 90 days' };
  var state = { range: pref('frcstats-range') || '7', who: pref('frcstats-who') || 'all', data: null, table: false, shown: 40, downs: 8, ups: 5, filter: '' };

  function since(range) {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    if (range !== 'today') d.setDate(d.getDate() - (parseInt(range, 10) - 1));
    return d.toISOString().replace(/\.\d+Z$/, 'Z');
  }
  function gate(msg) {
    $('app').hidden = true; $('controls').hidden = true; $('gate').hidden = false;
    $('gatemsg').hidden = !msg; $('gatemsg').textContent = msg || '';
    $('key').focus();
  }
  var MSG = {
    wrong_key: 'That key didn\u2019t match. Copy it again from where you saved it and try once more.',
    slow_down: 'Too many tries. Wait an hour, then try again.',
    no_key: 'The stats key isn\u2019t set up yet. Double-click 3-add-stats-key in the frc-chat folder, then come back.',
    no_db: 'The chat database isn\u2019t connected to this Worker.',
    failed: 'The numbers could not be read just now. Press Refresh in a minute.'
  };
  function load() {
    var key = get('frcstats-key');
    if (!key) return gate('');
    fetch('stats/data', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit', cache: 'no-store',
      body: JSON.stringify({ key: key, range: state.range, who: state.who, since: since(state.range), tz: -new Date().getTimezoneOffset() }) })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (x) {
        if (x.status === 401 || x.status === 429 || x.status === 503) { if (x.status === 401) drop('frcstats-key'); return gate(MSG[x.d.error] || MSG.failed); }
        if (x.status !== 200) { if (!state.data) return gate(MSG.failed); return; }
        state.data = x.d; state.shown = 40; state.downs = 8; state.ups = 5;
        $('gate').hidden = true; $('controls').hidden = false; $('app').hidden = false;
        render();
      })
      .catch(function () { if (!state.data) gate(MSG.failed); });
  }

  // ---------- pieces ----------
  function bars(rows, label) {
    var max = Math.max.apply(null, rows.map(function (r) { return r.n; }).concat([1]));
    return '<div class="bars" role="list" aria-label="' + esc(label) + '">' + rows.map(function (r) {
      return '<span role="listitem">' + esc(r.label) + '</span><span class="track" aria-hidden="true"><i style="width:' + (r.n / max * 100).toFixed(1) + '%"></i></span><span class="v num">' + n(r.n) + '</span>';
    }).join('') + '</div>';
  }
  function slots(d) {
    var out = [], by = {}, i, t, k, start = new Date(d.since), now = new Date();
    d.buckets.forEach(function (b) { by[b.b] = b; });
    function pad(x) { return (x < 10 ? '0' : '') + x; }
    if (d.range === 'today') {
      for (i = 0; i <= now.getHours(); i++) {
        k = start.getFullYear() + '-' + pad(start.getMonth() + 1) + '-' + pad(start.getDate()) + ' ' + pad(i);
        out.push({ key: k, label: (i % 12 || 12) + (i < 12 ? ' AM' : ' PM'), tick: i % 6 === 0, b: by[k] });
      }
    } else {
      t = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      for (i = 0; t <= now && i < 100; i++) {
        k = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
        out.push({ key: k, label: (t.getMonth() + 1) + '/' + t.getDate(), long: t.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }), b: by[k] });
        t.setDate(t.getDate() + 1);
      }
      var every = Math.ceil(out.length / 8);
      out.forEach(function (s, j) { s.tick = (out.length - 1 - j) % every === 0; });
    }
    out.forEach(function (s) { s.b = s.b || { quick: 0, smart: 0, up: 0, down: 0 }; });
    return out;
  }
  function niceMax(v) {
    if (v <= 4) return 4;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), f = v / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 8 ? 8 : 10) * p;
  }
  function chart(d) {
    var s = slots(d), box = $('plot'); if (!box) return;
    var W = Math.max(300, box.clientWidth), H = 230, L = 34, R = 6, T = 10, B = 26, pw = W - L - R, ph = H - T - B;
    var max = niceMax(Math.max.apply(null, s.map(function (x) { return x.b.quick + x.b.smart; }).concat([1])));
    var step = pw / s.length, bw = Math.max(2, Math.min(24, step * 0.66)), g = '', i, y;
    for (i = 0; i <= 4; i++) {
      y = T + ph - ph * i / 4;
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="var(--' + (i ? 'rule' : 'axis') + ')" stroke-width="1"/>' +
        '<text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end">' + n(max * i / 4) + '</text>';
    }
    function seg(x, y0, h, fill, round) {
      if (h <= 0) return '';
      var r = round ? Math.min(4, bw / 2, h) : 0, top = y0 - h;
      return '<path fill="var(--' + fill + ')" d="M' + x + ' ' + y0 + 'V' + (top + r) + 'Q' + x + ' ' + top + ' ' + (x + r) + ' ' + top + 'H' + (x + bw - r) + 'Q' + (x + bw) + ' ' + top + ' ' + (x + bw) + ' ' + (top + r) + 'V' + y0 + 'Z"/>';
    }
    s.forEach(function (x, j) {
      var cx = L + step * j + step / 2, bx = cx - bw / 2, base = T + ph;
      var hq = x.b.quick / max * ph, hs = x.b.smart / max * ph, gap = hq > 0 && hs > 0 ? 2 : 0;
      g += seg(bx, base, hq, 's1', hs <= 0) + seg(bx, base - hq - gap, Math.max(0, hs - gap), 's2', true);
      if (x.tick) g += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(x.label) + '</text>';
      g += '<rect data-i="' + j + '" x="' + (L + step * j) + '" y="' + T + '" width="' + step + '" height="' + ph + '" fill="transparent"/>';
    });
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Questions per ' + (d.range === 'today' ? 'hour' : 'day') + '. Use View as table for the numbers.">' + g + '</svg><div class="tip" id="tip" hidden></div>';
    var tip = $('tip');
    function show(e) {
      var t = e.target, j = t && t.getAttribute && t.getAttribute('data-i');
      if (j == null) { tip.hidden = true; return; }
      var x = s[+j];
      tip.innerHTML = '<b>' + esc(x.long || x.label) + '</b>' +
        '<span><i style="background:var(--s1)"></i>Everyday model: ' + n(x.b.quick) + '</span><br>' +
        '<span><i style="background:var(--s2)"></i>Setup and fitment model: ' + n(x.b.smart) + '</span><br>' +
        'Thumbs up ' + n(x.b.up) + ', thumbs down ' + n(x.b.down);
      tip.hidden = false;
      var left = (L + step * +j + step / 2) / W * box.clientWidth;
      tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, left - tip.offsetWidth / 2)) + 'px';
      tip.style.top = '4px';
    }
    box.onpointermove = show; box.onpointerdown = show; box.onpointerleave = function () { tip.hidden = true; };
  }
  function dayTable(d) {
    var s = slots(d).reverse();
    return '<div class="scroll"><table><thead><tr><th>' + (d.range === 'today' ? 'Hour' : 'Day') + '</th><th class="n">Everyday model</th><th class="n">Setup and fitment model</th><th class="n">Questions</th><th class="n">Thumbs up</th><th class="n">Thumbs down</th></tr></thead><tbody>' +
      s.map(function (x) { return '<tr><td>' + esc(x.long || x.label) + '</td><td class="n">' + n(x.b.quick) + '</td><td class="n">' + n(x.b.smart) + '</td><td class="n">' + n(x.b.quick + x.b.smart) + '</td><td class="n">' + n(x.b.up) + '</td><td class="n">' + n(x.b.down) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function testTag(r) { return r.test ? '<span class="tag">My test</span>' : ''; }
  function rated(r, down) {
    var kind = /^t:/.test(r.kind) ? KIND.topic : (KIND[r.kind] || '');
    return '<li><div class="meta">' + (down ? '<span class="why">' + ICON_DOWN + esc(REASON[r.reason] || REASON.other) + '</span>' : '') +
      '<time>' + esc(when(r.at)) + '</time>' + (kind ? '<span>' + esc(kind) + '</span>' : '') + (r.page ? '<span>on ' + esc(r.page) + '</span>' : '') + testTag(r) + '</div>' +
      '<div class="qa">' + (r.q ? '<p><b>Asked:</b> ' + esc(r.q) + '</p>' : '') + (r.a ? '<p class="a clamp"><b>Answered:</b> ' + esc(r.a) + '</p><button type="button" class="linkish" data-open>Show the whole answer</button>' : '') +
      (r.comment ? (r.cflag ? '<p class="note" hidden><b>Customer\u2019s note:</b> ' + esc(r.comment) + '</p><p class="a">Customer\u2019s note hidden: language. <button type="button" class="linkish" data-note>Show it</button></p>' : '<p class="note"><b>Customer\u2019s note:</b> ' + esc(r.comment) + '</p>') : '') + '</div></li>';
  }
  function ratedList(rows, down, period) {
    var shown = down ? state.downs : state.ups;
    if (!rows.length) return '<p class="empty">Nothing here ' + period + '.</p>';
    return '<ul class="list">' + rows.slice(0, shown).map(function (r) { return rated(r, down); }).join('') + '</ul>' +
      (rows.length > shown ? '<button type="button" class="linkish more" data-more="' + (down ? 'downs' : 'ups') + '">Show ' + Math.min(20, rows.length - shown) + ' more</button>' : '');
  }
  // The assistant's answer as it was written, with its on-screen markers turned into plain notes.
  function answerHtml(a) {
    return esc(a).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\[\[show:\s*([^\]]*)\]\]/g, '<i>[showed parts: $1]</i>').replace(/\[\[([a-z]+)(?::\s*([^\]]*))?\]\]/g, '<i>[$1 button]</i>').replace(/\n+/g, '<br>');
  }
  function askedList(d) {
    var f = state.filter.toLowerCase(), rows = d.questions.filter(function (r) { return !f || (String(r.q) + ' ' + String(r.a || '')).toLowerCase().indexOf(f) >= 0; });
    if (!rows.length) return '<p class="empty">' + (f ? 'No questions match that filter.' : 'No questions in this period yet.') + '</p>';
    return '<ul class="list asked">' + rows.slice(0, state.shown).map(function (r) {
      return '<li><time>' + esc(when(r.at)) + '</time><p>' + (r.q ? esc(r.q) : '<span class="sub">(text cleared after ' + d.keepTextDays + ' days)</span>') +
        (d.names.smart && r.model === d.names.smart ? ' <span class="tag">Setup and fitment model</span>' : '') + (r.turn > 1 ? ' <span class="tag">Follow-up</span>' : '') + ' ' + testTag(r) + '</p>' +
        (r.a ? '<div class="qa ans"><p class="a clamp"><b>Answered:</b> ' + answerHtml(r.a) + '</p><button type="button" class="linkish" data-open>Show the whole answer</button></div>' : '') + '</li>';
    }).join('') + '</ul>' + (rows.length > state.shown ? '<button type="button" class="linkish more" id="more">Show ' + Math.min(40, rows.length - state.shown) + ' more</button>' : '');
  }

  function render() {
    var d = state.data, t = d.totals, ratedN = d.up + d.down, h = '';
    var period = PERIOD[d.range];
    document.querySelectorAll('[data-range]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-range') === state.range ? 'true' : 'false'); });
    $('who').value = state.who;

    // helpful or not
    h += '<section class="sheet" aria-labelledby="h-verdict">';
    if (ratedN) {
      h += '<p class="verdict" id="h-verdict"><span class="num">' + n(d.up) + '</span> of <span class="num">' + n(ratedN) + '</span> rated answers were helpful ' + period + '</p>' +
        '<div class="split" aria-hidden="true">' + (d.up ? '<i class="up' + (d.down ? '' : ' only') + '" style="flex:' + d.up + '"></i>' : '') + (d.down ? '<i class="down' + (d.up ? '' : ' only') + '" style="flex:' + d.down + '"></i>' : '') + '</div>' +
        '<div class="ends"><span class="up">' + ICON_UP + '<span><b class="num">' + n(d.up) + '</b> thumbs up (' + Math.round(d.up / ratedN * 100) + '%)</span></span><span class="down">' + ICON_DOWN + '<span><b class="num">' + n(d.down) + '</b> thumbs down (' + Math.round(d.down / ratedN * 100) + '%)</span></span></div>';
    } else {
      h += '<p class="verdict" id="h-verdict">No answers rated ' + period + '</p><div class="split" aria-hidden="true"><i class="none"></i></div>' +
        '<p class="empty">Ask the chat a question, then tap the thumbs up or thumbs down under the answer. It shows here as soon as you press Refresh.</p>';
    }
    var orders = 0; Object.keys(d.orders).forEach(function (k) { orders += d.orders[k]; });
    var probs = t.errors + t.limits;
    h += '<div class="figs">' +
      '<div><b>' + n(t.questions) + '</b><span>Questions asked</span><small>' + n(t.quick) + ' everyday, ' + n(t.smart) + ' setup and fitment</small></div>' +
      '<div><b>' + n(t.convos) + '</b><span>Conversations</span><small>' + (t.convos ? (t.questions / t.convos).toFixed(1) + ' questions each' : 'none yet') + '</small></div>' +
      '<div><b>' + n(orders) + '</b><span>Order lookups</span><small>' + n(d.orders.found || 0) + ' found</small></div>' +
      '<div><b>' + (t.steps ? money(t.cost) : '$0.00') + '</b><span>Estimated AI cost</span><small>' + (t.questions ? 'about ' + (t.cost / t.questions < 0.01 ? (t.cost / t.questions * 100).toFixed(2) + '\u00a2' : money(t.cost / t.questions)) + ' a question' : 'nothing used') + '</small></div>' +
      '<div><b>' + n(probs) + '</b><span>Problems</span><small>' + (probs ? n(t.errors) + (t.errors === 1 ? ' AI error, ' : ' AI errors, ') + n(t.limits) + ' turned away' : 'none') + '</small></div>' +
      '</div></section>';

    // questions over time + why thumbs down
    h += '<div class="cols"><section class="sheet" aria-labelledby="h-day"><h2 id="h-day">Questions per ' + (d.range === 'today' ? 'hour' : 'day') + '</h2>' +
      '<div class="legend"><span><i style="background:var(--s1)"></i>Everyday model</span><span><i style="background:var(--s2)"></i>Setup and fitment model</span>' +
      '<button type="button" class="linkish" id="astable">' + (state.table ? 'View as chart' : 'View as table') + '</button></div>' +
      (state.table ? dayTable(d) : '<div class="plot" id="plot"></div>') + '</section>';
    var reasons = REASON_ORDER.map(function (k) { var r = d.reasons.filter(function (x) { return (x.reason || '') === k; })[0]; return { label: REASON[k], n: r ? r.n : 0 }; }).filter(function (r) { return r.n; }).sort(function (a, b) { return b.n - a.n; });
    h += '<section class="sheet" aria-labelledby="h-why"><h2 id="h-why">Why answers got a thumbs down</h2><p class="sub">The reason the customer tapped.</p>' +
      (reasons.length ? bars(reasons, 'Thumbs-down reasons') : '<p class="empty">No thumbs down ' + period + '.</p>') + '</section></div>';

    // the thumbs-downs themselves
    h += '<section class="sheet" aria-labelledby="h-down"><h2 id="h-down">Answers that got a thumbs down</h2><p class="sub">Newest first. These are the ones to fix.</p>' +
      '<div id="downs">' + ratedList(d.downs, true, period) + '</div></section>';

    // what they asked + side column
    h += '<div class="cols"><section class="sheet" aria-labelledby="h-asked"><h2 id="h-asked">What customers asked</h2><p class="sub">Every typed question and what the assistant answered, newest first. Emails and phone numbers are masked, and the text clears itself after ' + d.keepTextDays + ' days.</p>' +
      '<input class="filter" id="filter" type="search" placeholder="Filter, for example: clutch" aria-label="Filter questions" value="' + esc(state.filter) + '"><div id="asked">' + askedList(d) + '</div></section><div class="stack">';
    var tools = Object.keys(TOOL).map(function (k) { return { label: TOOL[k], n: d.tools[k] || 0 }; }).filter(function (r) { return r.n; }).sort(function (a, b) { return b.n - a.n; });
    h += '<section class="sheet" aria-labelledby="h-tools"><h2 id="h-tools">What the assistant looked up</h2><p class="sub">How often it checked each source to answer.</p>' + (tools.length ? bars(tools, 'Lookups') : '<p class="empty">No lookups ' + period + '.</p>') + '</section>';
    h += '<section class="sheet" aria-labelledby="h-kind"><h2 id="h-kind">Ratings by kind of answer</h2>' + (d.kinds.length ? '<table><thead><tr><th>Kind</th><th class="n">Thumbs up</th><th class="n">Thumbs down</th></tr></thead><tbody>' +
      d.kinds.map(function (k) { return '<tr><td>' + esc(KIND[k.kind] || k.kind) + '</td><td class="n">' + n(k.up) + '</td><td class="n">' + n(k.down) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="empty">No ratings ' + period + '.</p>') + '</section>';
    h += '<section class="sheet" aria-labelledby="h-ord"><h2 id="h-ord">Order lookups</h2><p class="sub">Counts only. Order numbers and emails are never saved here.</p>' + (orders ? '<table><tbody>' +
      Object.keys(ORDER).filter(function (k) { return d.orders[k]; }).map(function (k) { return '<tr><td>' + ORDER[k] + '</td><td class="n">' + n(d.orders[k]) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="empty">No order lookups ' + period + '.</p>') + '</section>';
    h += '</div></div>';

    // thumbs up
    h += '<section class="sheet" aria-labelledby="h-up"><h2 id="h-up">Answers that got a thumbs up</h2>' +
      '<div id="ups">' + ratedList(d.ups, false, period) + '</div></section>';

    // AI use and problems
    h += '<div class="cols"><section class="sheet" aria-labelledby="h-ai"><h2 id="h-ai">AI use and estimated cost</h2>' +
      (d.models.length ? '<div class="scroll"><table><thead><tr><th>Model</th><th class="n">Questions</th><th class="n">AI calls</th><th class="n">Tokens in</th><th class="n">Tokens out</th><th class="n">Estimated cost</th></tr></thead><tbody>' +
        d.models.map(function (m) { return '<tr><td>' + esc(m.model) + '</td><td class="n">' + n(m.questions) + '</td><td class="n">' + n(m.steps) + '</td><td class="n">' + n(m.tin + m.cread + m.cwrite) + '</td><td class="n">' + n(m.tout) + '</td><td class="n">' + (m.priced ? money(m.cost) : 'no price on file') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="empty">No AI calls ' + period + '.</p>') +
      '<p class="foot">An estimate from Anthropic\u2019s list prices as checked on ' + esc(d.pricesChecked) + '. Your Anthropic bill is the real number. One question can take two or three AI calls while the assistant looks things up. Safety caps right now: ' + n(d.caps.daily) + ' AI calls a day in total, ' + n(d.caps.perVisitorHourly) + ' an hour per visitor.</p></section>';
    h += '<section class="sheet" aria-labelledby="h-prob"><h2 id="h-prob">Problems</h2>' + (d.problems.length ? '<div class="scroll"><table><thead><tr><th>When</th><th>What happened</th></tr></thead><tbody>' +
      d.problems.map(function (p) { return '<tr><td>' + esc(when(p.at)) + '</td><td>' + (p.type === 'limit' ? 'A visitor was told the chat is busy (safety cap reached)' : 'The AI did not answer') + (p.note && p.type !== 'limit' ? '<br><span class="sub">' + esc(p.note) + '</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="empty">No problems ' + period + '.</p>') + '</section></div>';

    h += '<p class="foot">Updated ' + esc(new Date(d.generated).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) + '. Chats from a browser marked as yours are tagged \u201cMy test\u201d.</p>';
    $('app').innerHTML = h;
    if (!state.table) chart(d);
  }

  // ---------- events ----------
  $('gateform').addEventListener('submit', function (e) {
    e.preventDefault();
    var k = $('key').value.trim(); if (!k) return;
    put('frcstats-key', k, $('keep').checked); $('key').value = '';
    load();
  });
  $('out').addEventListener('click', function () { drop('frcstats-key'); state.data = null; $('app').innerHTML = ''; gate(''); });
  $('refresh').addEventListener('click', load);
  $('who').addEventListener('change', function () { state.who = this.value; pref('frcstats-who', state.who); load(); });
  document.querySelector('.seg').addEventListener('click', function (e) {
    var r = e.target.getAttribute('data-range'); if (!r) return;
    state.range = r; pref('frcstats-range', r); load();
  });
  $('app').addEventListener('click', function (e) {
    var t = e.target;
    if (t.id === 'astable') { state.table = !state.table; render(); $('astable').focus(); }
    else if (t.id === 'more') { state.shown += 40; $('asked').innerHTML = askedList(state.data); }
    else if (t.hasAttribute('data-more')) { var w = t.getAttribute('data-more'); state[w] += 20; $(w).innerHTML = ratedList(state.data[w], w === 'downs', PERIOD[state.data.range]); }
    else if (t.hasAttribute('data-note')) { var holder = t.parentNode; holder.previousElementSibling.hidden = false; holder.parentNode.removeChild(holder); }
    else if (t.hasAttribute('data-open')) { var a = t.previousElementSibling; var open = a.classList.toggle('clamp'); t.textContent = open ? 'Show the whole answer' : 'Show less'; }
  });
  $('app').addEventListener('input', function (e) {
    if (e.target.id !== 'filter') return;
    state.filter = e.target.value; state.shown = 40; $('asked').innerHTML = askedList(state.data);
  });
  var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (state.data && !state.table) chart(state.data); }, 150); });
  load();
})();
</script>
</body>
</html>`;
