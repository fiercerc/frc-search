// Turns the parts lists in data/manuals/*.txt into site/manuals.json, the chat's "manual brain".
// Run: node scripts/build-manuals.js
// A .txt file starts with "# key: value" lines (kit, name, aliases, kit_sku, source, note), then section headings and "SKU | description" lines.
const fs = require('fs'), path = require('path');
const dir = path.resolve(__dirname, '../data/manuals'), out = path.resolve(__dirname, '../site/manuals.json');
const OTHER = /\b(MT\/SCT410|SCT\/MT410|MT410|SCT410)\b/i;
const kits = {};
fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort().forEach((f) => {
  const kit = { parts: [] };
  let section = '';
  fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/).forEach((line) => {
    line = line.trim();
    if (!line) return;
    const m = line.match(/^#\s*([a-z_]+):\s*(.*)$/i);
    if (m) { kit[m[1].toLowerCase()] = m[2].trim(); return; }
    const p = line.match(/^([A-Z0-9]{5,16})\s*\|\s*(.+)$/);
    if (p) { kit.parts.push({ s: p[1], n: p[2].trim(), g: section }); return; }
    section = line.replace(/\s*list$/i, '').trim();
  });
  if (!kit.kit) throw new Error(f + ': missing "# kit:" line');
  kit.aliases = (kit.aliases || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  // Parts whose own name says they are for a different model are kept, but marked, so the assistant never presents them as a match.
  kit.parts.forEach((x) => { if (OTHER.test(x.n) && !/MT48/i.test(x.n)) x.o = 1; });
  kits[kit.kit] = { id: kit.kit, name: kit.name, aliases: kit.aliases, kitSku: kit.kit_sku || '', source: kit.source || '', note: kit.note || '', parts: kit.parts };
});
fs.writeFileSync(out, JSON.stringify({ v: 1, built: new Date().toISOString().slice(0, 10), kits }));
console.log('manuals.json:', Object.keys(kits).length, 'kit(s),', Object.values(kits).reduce((n, k) => n + k.parts.length, 0), 'parts');
