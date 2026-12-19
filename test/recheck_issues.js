// After a rebuild: run every search on the log's "needs a fix" list against the NEW product list, so the FRC Hub can tell which
// ones work now. Writes site/frc-issues.json (public by design: search words and counts only, like the log's own summary).
// Usage: node test/recheck_issues.js site/frc-index.js
// Never stops a publish: if the log can't be read, it writes an empty list and says why.
const fs = require('fs');
const path = require('path');
global.window = global;
const idxPath = path.resolve(process.argv[2] || 'site/frc-index.js');
require(idxPath);
const data = global.FRCS_INDEX;
const S = require('../site/frc-search.js');
const out = path.join(path.dirname(idxPath), 'frc-issues.json');

function check(E, term) {
  const r = E.search(term);
  const hits = r.hits || [];
  const row = { term, results: hits.length, inStock: hits.filter((h) => h.q > 0).length };
  const first = r.exactSku || hits[0];
  if (first) row.first = { s: first.s, n: String(first.n).slice(0, 90) };
  if (r.option) row.option = { s: r.option.s, n: r.option.n };
  return row;
}

(async () => {
  const res = { built: data.built, checked: [], note: '' };
  try {
    const E = new S.Engine(data);
    if (data.cfg) E.setup(data.cfg);
    const log = data.cfg && data.cfg.log;
    if (!log) throw new Error('no search log address in the settings');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30000);
    const r = await fetch(log + (log.includes('?') ? '&' : '?') + 'summary=1', { signal: ctl.signal, redirect: 'follow' });
    clearTimeout(timer);
    const j = await r.json();
    const terms = [...new Set((j.issues || []).map((t) => String((t && t.term) || '').trim()).filter(Boolean))].slice(0, 60);
    res.checked = terms.map((t) => check(E, t));
    const fixed = res.checked.filter((c) => c.results > 0).length;
    console.log(`Re-checked ${terms.length} searches that needed a fix: ${fixed} find something now.`);
  } catch (e) {
    res.note = 'Not re-checked: ' + (e && e.message ? e.message : e);
    console.log(res.note);
  }
  fs.writeFileSync(out, JSON.stringify(res));
})();
