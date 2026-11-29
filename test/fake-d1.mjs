// A stand-in for Cloudflare D1 that runs the real SQL in memory (Node's built-in SQLite), so the checks exercise the actual queries.
import { DatabaseSync } from 'node:sqlite';

export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, binds) => ({
    bind: (...v) => stmt(sql, v),
    run: async () => { db.prepare(sql).run(...binds); return { success: true }; },
    all: async () => ({ results: db.prepare(sql).all(...binds), success: true }),
    first: async () => db.prepare(sql).get(...binds) || null,
    _go: () => (/^\s*select/i.test(sql) ? { results: db.prepare(sql).all(...binds), success: true } : (db.prepare(sql).run(...binds), { results: [], success: true }))
  });
  return {
    prepare: (sql) => stmt(sql, []),
    batch: async (list) => list.map((s) => s._go()),
    raw: db,
    rows: (sql, ...v) => db.prepare(sql).all(...v)
  };
}
