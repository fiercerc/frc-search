// The product list is kept fresh: the saved copy is used at once, then a quiet check asks whether a newer list exists.
const assert = require('assert');
const S = require('../site/frc-search.js');
const U = S._util;
let n = 0; const ok = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok -', name); });

const calls = [];
function fakeFetch(built, status) {
  return (url, opts) => { calls.push({ url, opts }); return status && status !== 200 ? Promise.reject(new Error('offline')) : Promise.resolve({ ok: true, text: () => Promise.resolve('window.FRCS_INDEX={"v":1,"built":"' + built + '","count":1,"items":[]};\n') }); };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await ok('reads the product file written as a script', () => {
    assert.strictEqual(U.parseIndexText('window.FRCS_INDEX={"v":1,"built":"A"};\n').built, 'A');
    assert.strictEqual(U.parseIndexText('{"built":"B"}').built, 'B');
  });
  await ok('the 10-minute ?v= label is dropped from the address', () => {
    assert.strictEqual(U.indexBase('https://fiercerc.github.io/frc-search/frc-index.js?v=2993416'), 'https://fiercerc.github.io/frc-search/frc-index.js');
  });
  await ok('the first read uses the saved copy (default cache mode), no label in the address', async () => {
    calls.length = 0; globalThis.fetch = fakeFetch('A');
    const d = await U.fetchIndex('https://x.test/frc-index.js?v=1', 'default');
    assert.strictEqual(d.built, 'A');
    assert.strictEqual(calls[0].url, 'https://x.test/frc-index.js');
    assert.strictEqual(calls[0].opts.cache, 'default');
    assert.strictEqual(calls[0].opts.credentials, 'omit');
  });
  await ok('a newer list is picked up by the quiet check (and the check asks the server, not the saved copy)', async () => {
    calls.length = 0; globalThis.fetch = fakeFetch('B'); let got = null;
    U.watchIndex('https://x.test/frc-index.js?v=1', { built: 'A' }, (d) => { got = d; });
    await wait(450);
    assert.ok(got && got.built === 'B');
    assert.strictEqual(calls[0].opts.cache, 'no-cache');
  });
  await ok('an unchanged list is left alone', async () => {
    globalThis.fetch = fakeFetch('A'); let hit = 0;
    U.watchIndex('https://x.test/frc-index.js', { built: 'A' }, () => { hit++; });
    await wait(450);
    assert.strictEqual(hit, 0);
  });
  await ok('a failed check changes nothing and raises nothing', async () => {
    globalThis.fetch = fakeFetch('B', 500); let hit = 0;
    U.watchIndex('https://x.test/frc-index.js', { built: 'A' }, () => { hit++; });
    await wait(450);
    assert.strictEqual(hit, 0);
  });
  console.log(n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
