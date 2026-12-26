// Checks for the chat assistant: it sends each kind of question to the right answer, finds parts with the real search,
// and keeps the store's policy facts in its answers. Run: node test/chat.test.js
const path = require('path');
global.window = global;
require(path.resolve(__dirname, '../data/frc-index.js'));
const data = global.FRCS_INDEX;
const S = require('../site/frc-search.js');
const C = require('../site/frc-chat.js');

let fails = 0, n = 0;
function ok(cond, msg) { n++; if (!cond) { fails++; console.error('FAIL: ' + msg); } }

// 1. Questions that should get a ready answer.
const topics = {
  'how much is shipping': 'shipping',
  'where are these shipped from': 'dropship',
  'where do you ship from': 'dropship',
  'do you drop ship': 'dropship',
  'will i get an invoice': 'invoice',
  'is there a packing slip in the box': 'invoice',
  'do you include a packing list': 'invoice',
  'do you offer free shipping?': 'shipping',
  'what are your shipping rates': 'shipping',
  'how long does shipping take': 'delivery',
  'when will my order ship': 'delivery',
  'do you ship on saturday': 'delivery',
  'where is my order': 'tracking',
  'I have not received my package': 'tracking',
  'what is the tracking number': 'tracking',
  'what is your return policy': 'returns',
  'can I get a refund': 'returns',
  'does tekin have a warranty': 'warranty',
  'it arrived damaged': 'warranty',
  'do you have any coupons': 'coupons',
  'is there a promo code': 'coupons',
  'military discount': 'military',
  'do you give a discount to veterans': 'military',
  'sponsor applications': 'sponsorship',
  'do you sponsor racers': 'sponsorship',
  'how do I become a team driver': 'sponsorship',
  'how can I join your race team': 'sponsorship',
  'where do I send my racing resume': 'sponsorship',
  'I can\'t find the part I need': 'special',
  'do you do special orders': 'special',
  'when will it be back in stock': 'stock',
  'do you ship to canada': 'international',
  'do you ship to alaska': 'international',
  'do you charge sales tax': 'tax',
  'do you take paypal': 'payment',
  'do you take affirm': 'payment',
  'what are your hours': 'contact',
  'what is your phone number': 'contact',
  'can I pick up my order': 'contact',
  'I need to cancel my order': 'cancel',
  'wrong address on my order': 'cancel',
  'do you sell gift cards': 'giftcert',
  'what brands do you carry': 'brands',
  'I forgot my password': 'account',
  'will it fit': 'fitment',
  'can I talk to a person': 'contact',
  'thanks, where is my order': 'tracking'
};
Object.keys(topics).forEach((q) => {
  const r = C.route(q);
  ok(r.kind === 'topic' && r.id === topics[q], `"${q}" should answer topic ${topics[q]}, got ${JSON.stringify(r)}`);
});

// 2. Small talk.
[['hi', 'greet'], ['hello there', 'greet'], ['thanks', 'thanks'], ['thank you so much', 'thanks'], ['are you a robot?', 'bot'], ['is this a real person', 'bot'], ['bye', 'bye']].forEach(([q, id]) => {
  const r = C.route(q);
  ok(r.kind === 'smalltalk' && r.id === id, `"${q}" should be small talk ${id}, got ${JSON.stringify(r)}`);
});

// 3. Parts: these go to the search (a policy topic may sit behind as a fallback).
['EB48 2.2 shock tower', 'tkr6252', 'Hobbywing 3652', 'do you have the tekno nb48 2.2 front shock tower in stock?', 'will the tkr6252 fit my nb48',
 'when will the nb48 2.2 kit be back in stock', 'servo'].forEach((q) => {
  const r = C.route(q);
  ok(r.kind === 'search', `"${q}" should be a part search, got ${JSON.stringify(r)}`);
});
ok(C.route('do you have the tekno nb48 2.2 front shock tower in stock?').ask === true, 'a stock question should be marked as one');
ok(C.route('when will the nb48 2.2 kit be back in stock').fallback === 'stock', 'a named kit "back in stock" falls back to the stock topic');

// 4. The cleaned-up search text still finds the right parts in the real product list.
const E = new S.Engine(data);
global.FRCSearch = { engine: E, search: (q, o) => E.search(q, o) };
const cq = C.cleanQuery('Do you have the Tekno NB48 2.2 front shock tower in stock?');
ok(/tekno/.test(cq) && /nb48/.test(cq) && /shock tower/.test(cq) && !/do you|in stock/.test(cq), 'cleanQuery keeps the part words and drops the chat words: ' + cq);
const r1 = E.search(C.cleanQuery('tkr6252'));
ok(r1.exactSku && r1.exactSku.s === 'TKR6252', 'tkr6252 finds part TKR6252');
const r2 = E.search(cq);
ok(r2.hits.length > 0 && /shock tower/i.test(r2.hits[0].n), 'a shock tower question finds a shock tower first: ' + (r2.hits[0] && r2.hits[0].n));
const r3 = E.search(C.cleanQuery('Do you carry Hobbywing ESCs?'));
ok(r3.hits.length > 0, 'a Hobbywing ESC question finds products');

// 5. The store's policy facts must stay in the answers (taken from the store's own pages).
const text = (id) => C.topics.find((t) => t.id === id).text.join(' ');
ok(/\$100 or more ship free by ground/.test(text('shipping')) && /lower 48/.test(text('shipping')) && /Canada Post/.test(text('shipping')), 'free ground shipping at $100 or more to the lower 48, Canada Post option');
ok(/1:00 PM/.test(text('delivery')) && /2 to 4 days/.test(text('delivery')) && /complete order is ready/.test(text('delivery')), 'same-day processing, 1:00 PM cutoff, 2 to 4 days, ships when complete');
ok(/30 days/.test(text('returns')) && /15%/.test(text('returns')) && /unopened/.test(text('returns')), 'returns: 30 days, up to 15% restocking, unopened');
ok(/manufacturers handle warranty directly/.test(text('warranty')) && !/\d+ days/.test(text('warranty')), 'warranty: manufacturer first, no day counts quoted from memory');
ok(/708-737-7615|\{phone\}/.test(text('contact')), 'phone number');
ok(C.MANUAL_LINE === 'Please use the instruction manual for the kit(s) listed to verify compatibility and no additional items are necessary before purchasing.', 'the approved instruction-manual line is unchanged');
ok(!/military/i.test(text('coupons')), 'coupon answer does not mention military pricing');
// Team sponsorship: facts from the Team Sponsorship page, and "open" only inside the application window.
{
  const sp = C.topics.find((t) => t.id === 'sponsorship');
  const all = text('sponsorship');
  ok(/info@fiercercsolutions\.com/.test(all) && /PDF preferred/.test(all) && /Team Driver Application/.test(all) && /don’t renew on their own/.test(all) && /email every applicant/.test(all), 'sponsorship: how to apply, renewals and replies come from the page');
  ok(!/local hobby shop|age|free product|discount/i.test(all), 'sponsorship: no benefits, ages or local-shop wording');
  const before = C.topicText(sp, new Date('2026-12-15T18:00:00Z')).join(' ');
  const last = C.topicText(sp, new Date('2026-12-23T05:30:00Z')).join(' '); // 11:30 PM Dec 22 in Chicago
  const after = C.topicText(sp, new Date('2026-12-23T06:30:00Z')).join(' '); // 12:30 AM Dec 23 in Chicago
  ok(/open until Tuesday, December 22, 2026/.test(before) && !/\{window\}/.test(before), 'sponsorship: open with the deadline before Dec 22');
  ok(/open until/.test(last), 'sponsorship: still open late on Dec 22 Central time');
  ok(/closed right now/.test(after) && !/December 22/.test(after), 'sponsorship: closed after Dec 22, no stale date');
  ok(/\[\[link: sponsorship\]\]/.test(sp.note) && sp.links.indexOf('sponsorship') === 0, 'sponsorship: page button');
}
['team driver setup for my eb48 2.2', 'team driver setups', 'team associated b7 front arms', 'tekno team driver setup sheet'].forEach((q) => {
  const r = C.route(q);
  ok(!(r.kind === 'topic' && r.id === 'sponsorship') && r.fallback !== 'sponsorship', `"${q}" is not a sponsorship question, got ${JSON.stringify(r)}`);
});
// every follow-up chip and link points at something real
const ids = new Set(C.topics.map((t) => t.id));
C.topics.forEach((t) => (t.follow || []).forEach((f) => ok(ids.has(f), `${t.id} follows up with unknown topic ${f}`)));
C.topics.forEach((t) => ok(t.chip && t.text.length, `${t.id} has a chip label and text`));

// 6. Phone hours (Central time; daylight time ended Nov 1, 2026).
ok(C.phonesOpen(new Date('2026-11-02T16:00:00Z')) === true, 'Monday 10:00 AM Central is open');
ok(C.phonesOpen(new Date('2026-11-02T14:00:00Z')) === true, 'Monday 8:00 AM Central is open');
ok(C.phonesOpen(new Date('2026-11-02T13:59:00Z')) === false, 'Monday 7:59 AM Central is closed');
ok(C.phonesOpen(new Date('2026-11-02T22:59:00Z')) === true, 'Monday 4:59 PM Central is open');
ok(C.phonesOpen(new Date('2026-11-02T23:00:00Z')) === false, 'Monday 5:00 PM Central is closed');
ok(C.phonesOpen(new Date('2026-11-07T16:00:00Z')) === false, 'Saturday is closed (by appointment)');
ok(C.phonesOpen(new Date('2026-07-15T14:00:00Z')) === true, 'Wednesday 9:00 AM Central daylight time is open');

// 7. Card numbers are never processed; part numbers are not mistaken for cards.
ok(C.looksLikeCard('my card is 4111 1111 1111 1111'), 'a card number is caught');
ok(!C.looksLikeCard('tkr6252'), 'a part number is not a card');
ok(!C.looksLikeCard('asc91803 and 1234'), 'a short number list is not a card');
ok(C.redact('call me 708-555-1212 or a@b.com').indexOf('708') < 0, 'redact hides phone numbers and emails');

// 8. Money and text safety.
ok(C.money(699.99) === '$699.99' && C.money(1234.5) === '$1,234.50', 'money formatting');
ok(C.fmt('a <b>x</b> **bold** {phone}').indexOf('<b>x') < 0 && /<strong>bold<\/strong>/.test(C.fmt('**bold**')), 'text is escaped, **bold** works');


// ---- v2: the AI helper tools, reply parsing, hours line ----
{
  const manuals = require('../site/manuals.json');
  const kit = (input) => C.runTool('kit_parts', input, E, manuals);
  const k1 = kit({ kit: 'Tekno MT48 2.0', part: 'suspension arms' });
  ok(k1.vehicle && /MT48 2\.0/.test(k1.vehicle) && k1.manual_on_file === true, 'kit_parts finds the MT48 2.0 kit by a loose name');
  const skus = k1.parts.map((x) => x.sku);
  ok(skus.indexOf('TKR9616') >= 0 && skus.indexOf('TKR9430B') >= 0, 'MT48 2.0 arms: front TKR9616 and rear TKR9430B come from the manual list');
  ok(k1.parts.every((x) => x.in_catalog === true || x.in_catalog === false), 'kit_parts says whether each part is in the catalog');
  ok(k1.parts.find((x) => x.sku === 'TKR9616').in_stock === true || k1.parts.find((x) => x.sku === 'TKR9616').in_stock === false, 'kit_parts carries live stock');
  const k2 = kit({ kit: 'mt48-2.0', part: 'wheelie bar' });
  ok(k2.parts.length === 1 && k2.parts[0].other_model === true, 'a part labelled for another model (MT410) is flagged other_model');
  const k3 = kit({ kit: 'Traxxas Slash' });
  ok(k3.error && Array.isArray(k3.known_kits), 'an unknown kit says no manual is on file');
  const k4 = kit({ kit: 'MT48 2.0', part: 'zzzz nothing' });
  ok(k4.matched === 0 && Array.isArray(k4.sections), 'no match lists the manual sections instead');
  const sp = C.runTool('search_parts', { query: 'tkr6252' }, E, manuals);
  ok(sp.count >= 1 && sp.results[0].sku === 'TKR6252' && typeof sp.results[0].in_stock === 'boolean', 'search_parts returns compact products');
  ok(!('q' in sp.results[0]) && !('qty' in sp.results[0]), 'search_parts never exposes stock counts');
  const pol = C.runTool('store_policy', { topic: 'returns' }, E, manuals);
  ok(/30 days/.test(pol.text.join(' ')), 'store_policy returns the approved returns wording');
  ok(C.runTool('store_policy', { topic: 'nope' }, E, manuals).error, 'unknown policy topic is an error');

  // Fitment from the catalog's own vehicle tags (any vehicle we carry parts for), not just kits with a manual.
  {
    const vk = (input) => C.runTool('kit_parts', input, E, manuals);
    const b = vk({ kit: 'Team Associated B6.4', part: 'arm' });
    ok(/B6\.4/.test(b.vehicle) && b.manual_on_file === false, 'a vehicle with no manual is still found from the catalog tags (B6.4)');
    ok(b.parts.length > 0 && b.parts.every((x) => x.fit === 'catalog_tag' && /arm/i.test(x.name)), 'catalog-tag rows are labelled catalog_tag and match the part words');
    const amb = vk({ kit: 'eb48' });
    ok(amb.ambiguous === true && amb.matches.length >= 3 && amb.matches.some((m) => /EB48 2\.2/.test(m)), 'a name that fits several versions asks which one (EB48)');
    const mb = vk({ kit: 'mbx8', part: 'arm' });
    ok(mb.vehicle === 'Mugen Seiki MBX8' && Array.isArray(mb.other_matches) && mb.other_matches.length > 0, 'the plain model wins over its ECO / Worlds variants and the others are listed');
    const eb = vk({ kit: 'EB48 2.2', part: 'suspension arms' });
    const ebs = eb.parts.map((x) => x.sku);
    ok(eb.manual_on_file && ebs.indexOf('TKR9284C') >= 0 && ebs.indexOf('TKR9286B') >= 0, 'EB48 2.2 rear TKR9284C and front TKR9286B arms come from its manual');
    ok(vk({ kit: 'ET48 2.2', part: 'suspension arms' }).parts.map((x) => x.sku).indexOf('TKR9436B') >= 0, 'ET48 2.2 front arms TKR9436B come from its manual');
    const pin = vk({ kit: 'MT48 2.0', part: 'pinion' });
    ok(pin.parts.some((x) => x.sku === 'TKR4177' && x.fit === 'catalog_tag') && pin.parts.some((x) => x.fit === 'manual'), 'parts the manual does not list (motor pinions) still come back from the catalog tags, next to the manual rows');
    const big = vk({ kit: 'MT48 2.0' });
    ok(big.parts.length === 14 && big.matched > 100 && /Narrow/.test(big.note) && /general hardware/.test(big.generic_hidden), 'a broad ask is capped at 14 rows with a note, general hardware left out');
    ok(vk({ kit: 'mt482.0', part: 'arms' }).manual_on_file === true, 'run-together names still find the manual (mt482.0)');
    const f = C.runTool('search_parts', { query: 'suspension arms', vehicle: 'ET48 2.2' }, E, manuals);
    const fid = E.veh.indexOf('Tekno RC ET48 2.2');
    ok(f.vehicle === 'Tekno RC ET48 2.2' && f.count > 0 && f.results.every((r) => (E.items.find((it) => it.s === r.sku).v || []).indexOf(fid) >= 0), 'search_parts with a vehicle only returns parts tagged for that vehicle');
    const fz = C.runTool('search_parts', { query: 'suspension arms', vehicle: 'Traxxas Slash' }, E, manuals);
    ok(fz.vehicle_note && fz.count > 0, 'an unknown vehicle leaves the search unfiltered and says so');
    ok(C.runTool('kit_parts', { kit: 'zzzz' }, E, manuals).error, 'nonsense vehicle names are an error');
  }

  // ---- Kit pages: the store's own Replacement / Option Parts tabs, manual and setup sheets ----
  {
    const page = '<ul><li><a href="#tab-7" class="r-tabs-anchor">Instruction Manual</a></li><li><a href="#tab-8">Setup Sheets</a></li><li><a href="#tab-9">Replacement Parts</a></li><li><a href="#tab-10">Option Parts</a></li></ul>' +
      '<div id="tab-7" class="r-tabs-panel"><div class="info"><a href="/assets/images/MT48-20-Instructions-REV01.pdf">&#128196; Click for Instruction Manual</a></div></div>' +
      '<div id="tab-8" class="r-tabs-panel"><div class="info"><div class="frc-setup-sheets"><p>Factory baseline setup</p><a href="/assets/images/FRC-Tekno-MT48-2.0-Factory-Baseline-Setup-Sheet.pdf" target="_blank"><span style="x">&#128221; Tekno Factory Baseline Setup</span><span>Factory baseline</span></a><a href="/assets/images/blank.pdf"><span>Blank Setup Sheet</span></a></div></div></div>' +
      '<div id="tab-9" class="r-tabs-panel"><div class="frcp" data-feed="1"><table class="frcp-t"><tr data-sku="TKR9616" data-cid="14612" data-in="1"><td class="ph"><img alt="x"></td><td class="pn"><a href="/p">TKR9616</a></td><td class="ds">Suspension Arms (front, 2pcs, MT48 2.0)</td><td class="av">In stock</td></tr>' +
      '<tr data-sku="TKR9430B" data-cid="1" data-in="0"><td class="pn">TKR9430B</td><td class="ds">Suspension Arms (rear, 2pcs, ET/NT48 2.2)</td></tr><tr data-sku="ZZZ0001" data-cid="2" data-in="0"><td class="ds">Mystery Arms &amp; Pins</td></tr></table></div></div>' +
      '<div id="tab-10" class="r-tabs-panel"><div class="frcp" data-feed="1"><table class="frcp-t"><tr data-sku="TKR9415" data-cid="3" data-in="1"><td class="ds">Aluminum Arms Option (front)</td></tr></table></div></div></nav><table><tr data-sku="NOPE1"><td class="ds">not a part list</td></tr></table>';
    const kp = C.parseKitPage(page);
    ok(kp.replacement.length === 3 && kp.replacement[0].s === 'TKR9616' && kp.replacement[0].q === true && kp.replacement[1].q === false, 'kit page: replacement parts rows are read with their stock flag');
    ok(kp.option.length === 1 && kp.option[0].s === 'TKR9415', 'kit page: option parts are kept apart from replacement parts, and other tables are ignored');
    ok(kp.replacement[2].n === 'Mystery Arms & Pins', 'kit page: HTML entities in part names are cleaned');
    ok(kp.manual === '/assets/images/MT48-20-Instructions-REV01.pdf', 'kit page: instruction manual link found');
    ok(kp.sheets.length === 2 && kp.sheets[0].title === 'Tekno Factory Baseline Setup' && /Baseline/.test(kp.sheets[0].url), 'kit page: setup sheets listed with clean titles');
    kp.sku = 'TKR9603'; kp.name = 'Tekno RC MT48 2.0 Kit'; kp.url = '/kit.html';
    const r = C.runTool('kit_parts', { kit: 'MT48 2.0', part: 'arms' }, E, { kits: {} }, { kit: kp });
    const by = Object.fromEntries(r.parts.map((x) => [x.sku, x]));
    ok(by.TKR9616 && by.TKR9616.fit === 'manual' && by.TKR9616.price > 0 && by.TKR9430B.fit === 'manual', 'kit_parts: replacement-tab parts come back as manual fits with live catalog price');
    ok(by.TKR9415 && by.TKR9415.fit === 'option', 'kit_parts: option-tab parts are labelled option');
    ok(by.ZZZ0001 && by.ZZZ0001.in_catalog === false && r.parts.indexOf(by.ZZZ0001) > r.parts.indexOf(by.TKR9616), 'kit_parts: parts we do not carry sort last');
    ok(r.manual_on_file === true && r.docs && r.docs.kit_page === '/kit.html' && r.docs.setup_sheets === 2, 'kit_parts: says a parts list is on file and reports the kit documents');
    // A kit we carry few parts for (RC8B4.2e, 12/7/2026): only general hardware and supplies on its lists.
    {
      const row = (sku, inn, n) => '<tr data-sku="' + sku + '" data-in="' + inn + '"><td class="ds">' + n + '</td></tr>';
      const thin = '<a href="#tab-9">Replacement Parts</a><a href="#tab-10">Option Parts</a><div id="tab-9" class="r-tabs-panel"><div class="frcp"><table>' +
        row('ASC25188', 1, 'Screws, M3x20 mm BHCS') + row('ASC6588', 0, 'Black Grease, 4cc') + row('ASC81186', 1, 'RC8B3 Shock O-Rings') + row('ASC89278', 1, 'Washers, 2.6x6 mm') + row('ASC91048', 0, 'Heavy-duty Ballstuds, 8 mm') + row('ASC91492', 1, '12mm V2 Bleeder Gasket') +
        '</table></div></div><div id="tab-10" class="r-tabs-panel"><div class="frcp"><table>' + row('ASC1105', 1, 'FT Green Slime Shock Lube') + row('ASC1596', 1, 'FT Thread Locking Adhesive, blue') + row('ASC1737', 1, 'Factory Team Body Scissors') + '</table></div></div></nav>';
      const tk = C.parseKitPage(thin); tk.name = 'Team Associated RC8B4.2e Team Kit Electric'; tk.url = '/rc8b42e.html';
      const t1 = C.runTool('kit_parts', { kit: 'rc8b4.2e' }, E, { kits: {} }, { kit: tk });
      ok(t1.parts.length === 0 && /^9 general hardware/.test(t1.generic_hidden), 'kit_parts: screws, grease, washers, o-rings, ballstuds, gaskets, lube, thread lock and scissors are left out of a plain parts ask');
      ok(t1.kit_specific_in_stock === 0 && /very limited/.test(t1.limited_selection.note) && t1.limited_selection.answer_first === 'Honestly, our parts selection for the RC8B4.2e is very limited right now, but we do plan to stock more in the near future.', 'kit_parts: a kit with only generic parts in stock is a limited selection, with a ready first sentence');
      const t3 = C.runTool('kit_parts', { kit: 'rc8b4.2e', part: 'screws' }, E, { kits: {} }, { kit: tk });
      ok(t3.parts.length === 1 && t3.parts[0].sku === 'ASC25188' && t3.parts[0].generic === true, 'kit_parts: generic items come back, marked generic, when the customer asks for that kind of item');
      const t2 = C.runTool('kit_parts', { kit: 'rc8b4.2e', part: 'front arms' }, E, { kits: {} }, { kit: tk });
      ok(t2.matched === 0 && /very limited/.test(t2.limited_selection.note), 'kit_parts: the limited note comes back even when the part asked for is not listed');
      const m1 = C.runTool('kit_parts', { kit: 'MT48 2.0', part: 'arms' }, E, manuals), m2 = C.runTool('kit_parts', { kit: 'MT48 2.0' }, E, manuals);
      ok(m1.kit_specific_in_stock > 50 && m1.kit_specific_in_stock === m2.kit_specific_in_stock && !m1.limited_selection, 'kit_parts: a well-stocked kit is not limited, and the count covers the whole kit, not just the words asked about');
      ok(m1.parts.find((x) => x.sku === 'TKR9616').generic === undefined, 'kit_parts: a suspension arm is not generic');
      const firstGen = m2.parts.findIndex((x) => x.generic), lastSpec = m2.parts.map((x) => !x.generic && x.in_catalog && x.fit === 'manual').lastIndexOf(true);
      ok(firstGen < 0 || firstGen > lastSpec, 'kit_parts: generic hardware sorts after the kit-specific parts');
    }
    const d = C.runTool('kit_docs', { kit: 'MT48 2.0' }, E, null, { kit: kp });
    ok(d.kit_sku === 'TKR9603' && d.setup_sheets.length === 2 && d.instruction_manual, 'kit_docs: lists the manual and setup sheets for the kit');
    ok(C.runTool('kit_docs', { kit: 'MT48 2.0' }, E, null, {}).error, 'kit_docs: says so when a kit page has no documents');
    const setups = JSON.parse(require('fs').readFileSync(path.resolve(__dirname, '../site/setups.json'), 'utf8'));
    const d2 = C.runTool('kit_docs', { kit: 'MT48 2.0' }, E, null, { kit: kp, setups });
    ok(d2.factory_setup && d2.factory_setup.front.shock_oil === '850 CST' && d2.factory_setup.diff_oil.rear === '100k' && /may state them/.test(d2.note), 'kit_docs: returns the box-stock factory setup when we have the sheet read in');
    ok(!d.factory_setup && /cannot read the numbers/.test(d.note), 'kit_docs: no factory numbers when the sheet is not read in');
    ok(setups.kits.TKR9005.front.camber === '-2 deg' && setups.kits.TKR9005.rear.camber === '-2 deg' && setups.kits.TKR9005.front.spring === 'TKR6032B' && setups.kits.TKR9605.rear.spring === 'TKR6090', 'setups: EB48 2.2 camber is in; springs are as printed on the sheet (Pete: some fit both ends)');
    ok(Object.values(setups.kits).every((k) => k.front && k.rear && (k.front.shock_oil || k.front.shock_fluid) && (k.rear.shock_oil || k.rear.shock_fluid) && (!k.diff_oil || (k.diff_oil.front && k.diff_oil.center && k.diff_oil.rear))), 'setups: every kit has front and rear shock oil, and diff oils are always front, center, rear kept apart');
    ok(Object.entries(setups.kits).filter(([s]) => /^TKR/.test(s)).every(([, k]) => k.diff_oil && k.front.shock_oil), 'setups: every Tekno kit has its diff oils');
    ok(setups.kits.TKR9005.front.shock_oil === '500 CST' && setups.kits.TKR9005.rear.shock_oil === '600 CST' && setups.kits.TKR9605.diff_oil.front === '10k' && setups.kits.TKR9605.diff_oil.rear === '5k' && setups.kits.TKR9500.front.shock_oil === '700 CST' && setups.kits.TKR9500.rear.shock_oil === '600 CST', 'setups: front and rear values match the sheets (EB48 2.2, ET48 2.2, SCT410 2.0)');
    ok(Object.keys(setups.kits).filter((k) => !E.items.some((it) => it.s === k)).length <= 4, 'setups: kit numbers are real kits in the catalog (a few newer kits are not in the test snapshot)');
    {
      const a = setups.kits;
      ok(Object.keys(a).filter((s) => /^ASC/.test(s)).length === 12 && a.ASC90046.front.shock_fluid === '35wt' && a.ASC90046.rear.shock_fluid === '30wt' && a.ASC90046.front.camber === '-1 deg' && a.ASC90046.rear.camber === '-2 deg' && a.ASC90047.front.spring === 'Blue' && a.ASC90047.rear.spring === 'Gray', 'setups: Team Associated B7.1 and B7.1D front and rear values match the sheets');
      ok(a.ASC90057.diff_oil.front === '30K' && a.ASC90057.diff_oil.center === '500K' && a.ASC90057.diff_oil.rear === '20K' && a.ASC90059.diff_oil.center === '200K' && a.ASC80955.diff_oil.front === '15k' && a.ASC80954.diff_oil.front === '10K' && a.ASC80954.gearing.clutch_bell === '13T' && /no center diff/.test(a.ASC90050.diff_oil.center) && /slipper/.test(a.ASC90058.diff_oil.center), 'setups: Team Associated diff oils are front, center, rear as printed; the carpet B84 says it has a slipper, not a center diff');
    }
    ok(Object.keys(setups.kits).filter((s) => /^TKR/.test(s)).length === 10 && setups.kits.TKR6502.diff_oil.front === '15k' && setups.kits.TKR6502.diff_oil.center === '30k' && setups.kits.TKR6502.diff_oil.rear === '10k' && setups.kits.TKR7000.rear.toe === '3.5 deg' && setups.kits.TKR9501.diff_oil.rear === '50k' && setups.kits.TKR9501.front.shock_oil === '700 CST' && setups.kits.TKR9501.rear.shock_oil === '600 CST', 'setups: all ten Tekno kits are in, with the three read from their manuals');
    {
      const eb = C.findKitItem(E, null, 'EB48 2.2');
      const g1 = C.runTool('kit_docs', { kit: 'EB48 2.2' }, E, null, { kit: { name: eb.n, sku: eb.s, url: '/x', manual: '/m.pdf', sheets: [] }, setups });
      ok(g1.tuning_guide && /115\.5 mm front and 125 mm rear/.test(g1.tuning_guide.topics.droop) && !g1.tuning_guide.caution && g1.factory_setup.front.droop === '+4 mm', 'tuning guide: the EB48 2.2 gets Tekno\'s guide, with droop, and no caution');
      ok(d2.tuning_guide && /part numbers and starting numbers do not/.test(d2.tuning_guide.caution), 'tuning guide: another Tekno kit gets it with a caution about part numbers and starting numbers');
      const mk = (sku, name) => C.runTool('kit_docs', { kit: name }, { items: [{ s: sku, n: name + ' Team Kit', p: 400, u: 'k.html' }], veh: [] }, null, { kit: { name: name + ' Team Kit', sku, url: '/x', manual: '/m.pdf', sheets: [] }, setups });
      const b841 = mk('ASC90058', 'Team Associated RC10B84.1'), t84 = mk('ASC90057', 'Team Associated RC10T84'), b71 = mk('ASC90046', 'Team Associated RC10B7.1');
      ok(b841.tuning_guide && /kick-up 10 degrees/.test(b841.tuning_guide.topics.front_standard_position) && !b841.tuning_guide.caution && b841.factory_setup.front.shock_fluid === '42.5wt', 'tuning guide: the B84.1 gets Team Associated\'s pill insert page with its factory setup');
      ok(t84.tuning_guide && !t84.tuning_guide.caution && mk('ASC90055', 'Team Associated RC10B84 Classic').tuning_guide.caution && !b71.tuning_guide.topics.front_standard_position && b71.factory_setup.rear.camber === '-2 deg', 'tuning guide: the T84 has the same pill page; the B84 Classic gets it with a caution; the 2WD B7.1 does not get the 4WD front pill page');
      const t7g = mk('ASC70005', 'Team Associated RC10T7'), b71d = mk('ASC90047', 'Team Associated RC10B7.1D'), sc7 = mk('ASC70010', 'Team Associated RC10SC7');
      ok(/17\.5: 29\/72 \(6\.45:1\)/.test(b71.tuning_guide.topics.gearing) && !b71.tuning_guide.caution && /17\.5 Reedy S-Plus: 27\/81 \(7\.80:1\)/.test(t7g.tuning_guide.topics.gearing) && /21\.5/.test(b71.tuning_guide.topics.gearing) && !/21\.5/.test(t7g.tuning_guide.topics.gearing), 'tuning guide: the B7.1 and T7 each get their own gear ratio chart');
      ok(b71d.tuning_guide && !b71d.tuning_guide.caution && /17\.5 Reedy S-Plus: 26\/78 \(7\.80:1\)/.test(sc7.tuning_guide.topics.gearing) && /slip for 1 to 2 feet/.test(sc7.tuning_guide.topics.slipper_clutch) && !/27\/81/.test(sc7.tuning_guide.topics.gearing) && /slip for 1 to 2 feet/.test(t7g.tuning_guide.topics.slipper_clutch) && !/67mm/.test(t7g.tuning_guide.topics.pin_width), 'tuning guide: B7.1D shares the B7.1 pages; the SC7 and T7 have their full pages, each with its own gear chart');
      const rc8e = mk('ASC80955', 'Team Associated RC8B4.2e'), rc8n = mk('ASC80954', 'Team Associated RC8B4.2');
      ok(/101 mm front and 126 mm rear/.test(rc8e.tuning_guide.topics.setting_droop) && !rc8e.tuning_guide.caution && !rc8e.tuning_guide.topics.clutch && !rc8n.tuning_guide.caution && /81402/.test(rc8n.tuning_guide.topics.clutch) && /engine maker/.test(rc8n.tuning_guide.topics.engine_tuning), 'tuning guide: the RC8B4.2e gets its droop page; the nitro car gets its own guide with the clutch and linkage pages');
      ok(/Tekno/.test(g1.tuning_guide.source) && !g1.tuning_guide.topics.arm_mount_inserts && /Team Associated/.test(b841.tuning_guide.source) && !b841.tuning_guide.topics.droop, 'tuning guide: Tekno and Team Associated guides never mix');
      {
        const a = setups.kits;
        ok(a.HBS204576.front.shock_oil === '35 wt' && a.HBS204576.rear.shock_oil === '27.5 wt' && a.HBS204576.front.spring === 'Gold' && a.HBS204576.rear.spring === 'Orange' && a.HBS204576.diff_oil.front === '7,000' && a.HBS204576.diff_oil.center === '7,000' && a.HBS204576.diff_oil.rear === '4,000' && a.HBS204576.gearing.pinion === '16' && a.HBS204575.gearing.clutch_bell === '13' && !a.HBS204575.gearing.pinion, 'setups: HB truggies carry front and rear values and front, center, rear diff oils; the nitro truck has a clutch bell, the electric a pinion');
        ok(a.HBS204850.front.shock_oil === '45 wt' && a.HBS204850.rear.shock_oil === '40 wt' && a.HBS204850.diff_oil.center === '5,000' && a.HBS204855.diff_oil.center === '7,000' && a.HBS204855.rear.spring === 'Yellow' && a.HBS204900.front.ride_height === '24 mm' && a.HBS204900.rear.ride_height === '26 mm' && a.HBS204900.diff_oil.rear === '2,000', 'setups: HB D8 World Spec, E8 World Spec and D8 RS each keep their own numbers');
        ok(a.HBS204240.front.shock_oil === '50 wt' && a.HBS204240.rear.shock_oil === '40 wt' && a.HBS204240.diff.oil === '3K' && a.HBS204240.gearing.spur === '78' && a.HBS204820.diff_oil.front === '#10,000' && a.HBS204820.diff_oil.center === '#100,000' && a.HBS204820.diff_oil.rear === '#10,000' && /30 \/ 200 \/ 15/.test(a.HBS204820.diff_oil.note) && a.HBS204820.rear.toe.indexOf('3.5 deg') === 0, 'setups: HB D2 Evo and D4 Evo3 are in; the D4 leads with the kit build diff oils Pete confirmed and names the base sheet as an option');
        ok(a.MUGE2027.diff_oil.front === '#5,000' && a.MUGE2027.diff_oil.center === '#5,000' && a.MUGE2027.diff_oil.rear === '#2,000' && /#550/.test(a.MUGE2028.front.shock_oil) && a.MUGE2029.diff_oil.front === '#10,000' && a.MUGE2030.diff_oil.rear === '#7,000' && /#600/.test(a.MUGE2030.rear.shock_oil) && /Do not guess/.test(a.MUGE2027.not_listed) && !a.MUGE2027.front.ride_height, 'setups: Mugen kits hold only the oils the manual gives and say the rest is not listed');
        const run = (sku, name, ask) => C.runTool('kit_docs', { kit: name }, { items: [{ s: sku, n: name, p: 600, u: 'k.html' }], veh: [] }, null, { kit: { name, sku, url: '/x', manual: '/m.pdf', sheets: [{ title: 'Blank Setup Sheet', url: '/b.pdf' }, { title: 'Factory Baseline Setup', url: '/f.pdf' }] }, setups, ask });
        const mn = run('MUGE2027', 'Mugen Seiki MBX8R 1/8 Nitro Competition Buggy', 'my engine wont start what do i check');
        ok(JSON.stringify(mn).length <= 8800 && /glow plug/.test(mn.tuning_guide.topics.engine_wont_start) && mn.tuning_guide.more_topics.length > 0 && /call kit_docs again/.test(mn.tuning_guide.more_note) && mn.factory_setup.diff_oil.rear === '#2,000', 'tuning guide: a long guide is cut to fit, keeping the topic the customer asked about and naming the rest');
        const md = run('MUGE2027', 'Mugen Seiki MBX8R 1/8 Nitro Competition Buggy', 'what does more droop do');
        ok(/top shock screw/.test(md.tuning_guide.topics.droop) && JSON.stringify(md).length <= 8800, 'tuning guide: a different question brings a different part of the same guide');
        const me = run('MUGE2028', 'Mugen Seiki MBX8R ECO 1/8 Electric Buggy Kit', 'thicker center diff oil');
        ok(/more acceleration/.test(me.tuning_guide.topics.center_diff_oil) && !me.tuning_guide.topics.clutch && !me.tuning_guide.topics.engine_wont_start && !(me.tuning_guide.more_topics || []).some((k) => /clutch|engine/.test(k)) && JSON.stringify(me).length <= 8800, 'tuning guide: the electric Mugen gets no clutch or engine topics');
        const pist = run('MUGE2029', 'Mugen Seiki MBX8TR 1/8 Nitro Truggy Kit', 'pistons with smaller holes');
        ok(/LIGHTER oil/.test(pist.tuning_guide.topics.pistons) && /Softer clutch springs engage at lower rpm/.test(setups.guides.mugen_mbx8tr.topics.clutch), 'tuning guide: Mugen pistons keep the right direction (smaller holes, lighter oil)');
        const rs = run('HBS204900', 'HB Racing D8 RS 1/8 Competition Nitro Buggy', 'rear toe');
        ok(/3\.25 deg total/.test(rs.tuning_guide.topics.rear_toe_in) && /1 mm/.test(rs.tuning_guide.topics.throttle_linkage) && !rs.tuning_guide.more_topics && !run('HBS204576', 'HB Racing E8T Evo3 1/8th Competition Electric Truggy', 'rear toe').tuning_guide, 'tuning guide: HB D8 RS gets its rear settings and linkage pages; the E8T Evo3 has no guide and gets none borrowed');
        const d2e = run('HBS204240', 'HB Racing D2 Evo 1/10 Competition Electric Buggy', 'slipper');
        ok(/1\/8 turn/.test(d2e.tuning_guide.topics.slipper_clutch) && /30\.5 deg/.test(d2e.tuning_guide.topics.kickup_and_caster) && /Tight/.test(setups.guides.hb_d8t.topics.gear_mesh) && !setups.guides.hb_e8ws.topics.clutch, 'tuning guide: HB D2 Evo slipper and caster pages; D8T engine mount cams; the electric E8 has no clutch topic');
        const tk = C.runTool('kit_docs', { kit: 'EB48 2.2' }, E, null, { kit: { name: eb.n, sku: eb.s, url: '/x', manual: '/m.pdf', sheets: [] }, setups, ask: 'droop' });
        ok(tk.tuning_guide.topics.droop && JSON.stringify(tk).length <= 8800, 'tuning guide: Tekno answers still fit the size limit');
        const b7c = run('ASC90046', 'Team Associated RC10B7.1 Team Kit', 'what do team drivers run on carpet');
        ok(b7c.driver_sheets.length === 3 && b7c.driver_setups[0].driver === 'Brady Carrico' && b7c.driver_setups[0].front.shock_fluid === 'FT 40wt (#5476)' && b7c.driver_setups[0].rear.shock_fluid === 'FT 35wt (#5474)' && /one driver/.test(b7c.driver_note) && /newer kit versions, option parts and setup sheets may be available/.test(b7c.driver_note) && JSON.stringify(b7c).length <= 8800 && b7c.factory_setup.front.shock_fluid === '35wt', 'driver sheets: a carpet question brings the carpet driver setup first, front and rear kept apart, beside the factory baseline');
        const b7n = run('ASC90046', 'Team Associated RC10B7.1 Team Kit', 'what shock oil comes stock');
        ok(b7n.driver_sheets.length === 3 && !b7n.driver_setups && /offer them/.test(b7n.driver_note), 'driver sheets: a box-stock question gets only the list of driver sheets, not their numbers');
        const b7d = run('ASC90046', 'Team Associated RC10B7.1 Team Kit', 'chad due setup');
        ok(b7d.driver_setups.length === 1 && b7d.driver_setups[0].driver === 'Chad Due' && /topsoil/.test(b7d.driver_setups[0].conditions) && !run('HBS204576', 'HB Racing E8T Evo3 1/8th Competition Electric Truggy', 'team drivers carpet').driver_sheets, 'driver sheets: asking by name brings that driver; a kit with none read gets none');
        const b84c = run('ASC90050', 'Team Associated RC10B84 Team Kit', 'what do team drivers run on carpet');
        ok(b84c.driver_sheets.length === 10 && b84c.driver_setups.length === 2 && b84c.driver_setups.every((x) => /carpet/.test(x.conditions)) && b84c.driver_setups[0].driver === 'Brady Carrico' && b84c.driver_setups[0].diff_oil.front === '15k' && /none/.test(b84c.driver_setups[0].diff_oil.center) && JSON.stringify(b84c).length <= 8800, 'driver sheets: the B84 has ten; a carpet question brings two carpet setups, with diff oils front, center and rear');
        const b84r = run('ASC90050', 'Team Associated RC10B84 Team Kit', 'what diff oil does spencer rivkin run');
        ok(b84r.driver_setups[0].driver === 'Spencer Rivkin' && b84r.driver_setups[0].diff_oil.front === 'FT 10k (#5455)' && b84r.driver_setups[0].diff_oil.center === 'FT 80k (#5458)' && b84r.driver_setups[0].diff_oil.rear === 'FT 4k (#5444)' && b84r.driver_setups[0].front.shock_fluid === 'FT 35wt (#5474)' && b84r.driver_setups[0].rear.shock_fluid === 'FT 30wt (#5472)' && JSON.stringify(b84r).length <= 8800, 'driver sheets: asking by name on the B84 brings that driver with front, center and rear diff oils');
        const r8n = run('ASC80954', 'Team Associated RC8B4.2 Team Kit', 'what clutch does jermaine robinson run');
        ok(r8n.driver_sheets.length === 6 && r8n.driver_setups[0].driver === 'Jermaine Robinson' && /#81377/.test(r8n.driver_setups[0].clutch) && r8n.driver_setups[0].diff_oil.center === '17.5k' && r8n.driver_setups[0].front.shock_fluid === 'FT 42.5wt (#5477)' && r8n.driver_setups[0].rear.shock_fluid === 'FT 40wt (#5476)' && JSON.stringify(r8n).length <= 8800, 'driver sheets: the nitro RC8B4.2 has six, with clutch, engine and front, center, rear diff oils');
        const r8eu = run('ASC80956', 'Team Associated RC8B4.2 Euro Team Kit', 'team driver setup for dirt');
        ok(r8eu.driver_sheets.length === 6 && r8eu.driver_setups.length >= 1 && /dirt/.test(r8eu.driver_setups[0].conditions) && JSON.stringify(r8eu).length <= 8800, 'driver sheets: the Euro nitro kit shares the nitro sheets');
        const r8e = run('ASC80955', 'Team Associated RC8B4.2e Team Kit', 'what do team drivers run on carpet');
        ok(r8e.driver_sheets.length === 3 && r8e.driver_setups[0].driver === 'HyunKyu Jung' && r8e.driver_setups[0].diff_oil.front === '40K' && r8e.driver_setups[0].diff_oil.rear === '30k' && !r8e.driver_setups[0].clutch && r8e.driver_setups[0].rear.droop_block === '-8 mm', 'driver sheets: the electric RC8B4.2e carpet setup has no clutch and keeps front and rear droop apart');
        const t7c = run('ASC70005', 'Team Associated RC10T7 Team Kit', 'team driver setup for carpet');
        ok(t7c.driver_sheets.length === 3 && t7c.driver_setups.every((x) => /carpet/.test(x.conditions)) && /gear diff/.test(t7c.driver_setups[0].diff) && JSON.stringify(t7c).length <= 8800 && run('ASC70010', 'Team Associated RC10SC7 Team Kit', 'nick wautlet').driver_setups[0].front.shock_fluid === '500 CST', 'driver sheets: T7 carpet setups and the SC7 sheet are in');
        const b71dd = run('ASC90047', 'Team Associated RC10B7.1D Team Kit', 'what do the pros run');
        ok(b71dd.driver_sheets.length === 2 && b71dd.driver_setups.every((x) => x.driver !== 'Brady Carrico') && b71dd.factory_setup.front.spring === 'Blue', 'driver sheets: the B7.1D lists only its own two sheets beside its own factory setup');
        const ebc = run('TKR6502', 'Tekno RC EB410.2 1/10th 4WD Competition Electric Buggy Kit', 'what do team drivers run on carpet');
        ok(ebc.driver_sheets.length === 6 && ebc.driver_setups[0].driver === 'Tyler Hooks' && /black carpet/.test(ebc.driver_setups[0].conditions) && ebc.driver_setups[0].diff_oil.front === '15k' && ebc.driver_setups[0].diff_oil.center === '500k' && ebc.driver_setups[0].diff_oil.rear === '15k' && ebc.driver_setups[0].front.piston === '2 x 1.7' && ebc.driver_setups[0].rear.piston === '2 x 2.0' && ebc.factory_setup.diff_oil.center === '30k' && JSON.stringify(ebc).length <= 8800, 'driver sheets: Tekno EB410.2 has six; a carpet question brings the black carpet sheet with front, center and rear diff oils beside the factory setup');
        const ebw = run('TKR6502', 'Tekno RC EB410.2 1/10th 4WD Competition Electric Buggy Kit', 'jared wiggins setup for a loose outdoor track');
        ok(ebw.driver_setups[0].driver === 'Jared Wiggins' && /loamy/.test(ebw.driver_setups[0].conditions) && ebw.driver_setups[0].front.shock_oil === '600 (JTP brand)' && ebw.driver_setups[0].rear.shock_oil === '500 (JTP brand)' && /link length/.test(ebw.driver_setups[0].front.camber) && /No button exists/.test(ebw.driver_setups[0].button) && !ebw.driver_setups[0].source && /add \[\[docs\]\]/.test(ebc.driver_setups[0].button) && !JSON.stringify(ebc.driver_setups).includes('supplied by Pete') && setups.drivers.TKR6502.every((x) => x.source) && JSON.stringify(ebw).length <= 8800, 'driver sheets: the Wiggins outdoor sheet Pete supplied comes first for a loose outdoor question and says it has no button yet');
        const nbt = run('TKR9305', 'Tekno RC NB48 2.2 1/8th 4WD Competition Nitro Buggy Kit', 'jared tebo worlds setup');
        ok(nbt.driver_sheets.length === 2 && nbt.driver_setups[0].event === 'IFMAR Worlds' && nbt.driver_setups[0].diff_oil.front === '20K' && nbt.driver_setups[0].diff_oil.center === '30K' && nbt.driver_setups[0].diff_oil.rear === '6K' && nbt.driver_setups[0].front.shock_oil === '650 (JTP brand)' && nbt.driver_setups[0].rear.shock_oil === '600 (JTP brand)' && /3 x 1.00/.test(nbt.driver_setups[0].clutch) && nbt.factory_setup.diff_oil.front === '7k' && JSON.stringify(nbt).length <= 8800, 'driver sheets: Tebo NB48 2.2 Worlds sheet comes first when asked, with clutch and diff oils, beside the factory setup');
        const sct = run('TKR7000', 'Tekno RC SCT410SL 1/10th 4x4 Lightweight Short Course Truck Kit', 'team driver setup for clay');
        ok(sct.driver_sheets.length === 3 && sct.driver_setups[0].driver === 'Eric Fletcher' && sct.driver_setups[0].diff_oil.center === '30k' && run('TKR7202', 'Tekno RC ET410.2 1/10th 4WD Competition Electric Truggy Kit', 'kyle quast').driver_setups[0].rear.shock_oil === '350 (JTP brand)' && !run('TKR9005', 'Tekno RC EB48 2.2 1/8th 4WD Competition Electric Buggy Kit', 'team drivers carpet').driver_sheets, 'driver sheets: SCT410SL and ET410.2 sheets are in; the EB48 2.2 has none and borrows none');
        const old1 = run('TKR6502', 'Tekno RC EB410.2 1/10th 4WD Competition Electric Buggy Kit', 'tyler hooks thornhill turf setup');
        ok(old1.driver_setups[0].track === 'Thornhill' && /from 2019/.test(old1.driver_setups[0].age_note) && !setups.drivers.TKR6502.some((x) => x.age_note) && !run('TKR6502', 'Tekno RC EB410.2 1/10th 4WD Competition Electric Buggy Kit', 'jared wiggins bark river').driver_setups[0].age_note && JSON.stringify(old1).length <= 8800, 'driver sheets: a sheet two or more years old carries a note that newer option parts may not be on it; a current one does not');
        const hbt = run('HBS204575', 'HB Racing D8T Evo3 1/8th Competition Nitro Truggy', 'what do team drivers run');
        ok(hbt.driver_sheets.length === 1 && hbt.driver_setups[0].driver === 'Jared Tebo' && hbt.driver_setups[0].diff_oil.front === '30K' && hbt.driver_setups[0].diff_oil.center === '30K' && hbt.driver_setups[0].diff_oil.rear === '15K' && hbt.driver_setups[0].front.piston === '8 x 1.2 mm' && hbt.driver_setups[0].rear.piston === '8 x 1.3 mm' && /from 2023/.test(hbt.driver_setups[0].age_note) && hbt.factory_setup.diff_oil.rear === '4,000' && JSON.stringify(hbt).length <= 8800, 'driver sheets: HB D8T Evo3 has the Tebo ROAR Nationals sheet, front and rear apart, flagged as an older sheet, beside the factory setup');
        const mgn = run('MUGE2027', 'Mugen Seiki MBX8R 1/8 Nitro Competition Buggy', 'what did ryan maifield run');
        ok(mgn.driver_setups[0].driver === 'Ryan Maifield' && /MBX8 nitro form/.test(mgn.driver_setups[0].caution) && mgn.driver_setups[0].diff_oil.front === '10,000' && mgn.driver_setups[0].diff_oil.center === '10,000' && mgn.driver_setups[0].diff_oil.rear === '7,000' && /0\.95/.test(mgn.driver_setups[0].clutch) && mgn.factory_setup.diff_oil.rear === '#2,000' && JSON.stringify(mgn).length <= 8800, 'driver sheets: the Mugen nitro Maifield sheet says it is on the earlier MBX8 form and keeps its own diff oils apart from the kit numbers');
        const mge = run('MUGE2028', 'Mugen Seiki MBX8R ECO 1/8 Electric Buggy Kit', 'team driver setup');
        ok(mge.driver_setups[0].diff_oil.center === '7k' && !mge.driver_setups[0].clutch && /MBX8 ECO form/.test(mge.driver_setups[0].caution) && run('HBS204900', 'HB Racing D8 RS 1/8 Competition Nitro Buggy', 'team driver setup').driver_setups[0].caution.indexOf('D819RS') > 0 && run('HBS204240', 'HB Racing D2 Evo 1/10 Competition Electric Buggy', 'erik everett').driver_setups[0].front.shock_oil === '37.5 wt' && run('HBS204820', 'HB Racing D4 Evo3 1/10 Competition Electric Buggy', 'mason fuller').driver_setups[0].diff_oil.center === '200k' && !run('MUGE2030', 'Mugen Seiki MBX8TR ECO 1/8 Electric Truggy Kit', 'team driver setup').driver_sheets, 'driver sheets: the electric Mugen sheet has no clutch; D8 RS, D2 Evo and D4 Evo3 sheets are in; the MBX8TR ECO has none and borrows none');
        ok(C.fitGuide({ source: 's', topics: { a: 'x' } }, 'anything', 5000).topics.a === 'x' && !C.fitGuide({ source: 's', topics: { a: 'x' } }, '', 5000).more_topics, 'tuning guide: a short guide is passed whole');
      }
      ok(JSON.stringify(g1).length < 8800, 'kit_docs answer with setup and guide fits in one tool result (' + JSON.stringify(g1).length + ' chars)');
    }
    const vi = C.findVehicles(E, 'MT48 2.0').pick, kit = C.findKitItem(E, vi, '');
    ok(kit && kit.s === 'TKR9603', 'the MT48 2.0 kit product (TKR9603) is found from the catalog vehicle name');
    const kitOf = (txt) => { const k = C.findKitItem(E, C.findVehicles(E, txt).pick, txt); return k ? k.s : null; };
    ok(kitOf('ET48 2.2') === 'TKR9605' && kitOf('tekno eb48 2.2') === 'TKR9005' && kitOf('NT48 2.2') === 'TKR9401', 'Tekno kits are found by model name');
    ok(kitOf('B7.1') === 'ASC90046' && kitOf('RC10B7.1D') === 'ASC90047' && kitOf('team associated b7.1d') === 'ASC90047', 'Team Associated kits are found with or without the RC10 prefix, and B7.1 is not mixed up with B7.1D');
    ok(kitOf('MBX8TR ECO') === 'MUGE2030' && kitOf('mugen mbx8tr') === 'MUGE2029' && kitOf('MBX8R ECO') === 'MUGE2028', 'Mugen kits are found, ECO and nitro kept apart');
    ok(kitOf('B84') === 'ASC90050' && kitOf('B84D') === 'ASC90051' && kitOf('RC8B4.2e') === 'ASC80955', 'kits with no catalog vehicle tag are still found by name');
    ok(kitOf('B7') === null && kitOf('B74') === null && kitOf('MBX8') === null && kitOf('game changer') === null, 'a near miss (B7 vs B7.1, MBX8 vs MBX8R) or a non-vehicle kit never borrows another car\'s page');
    const two = '<div id="tab-9"><div class="frcp"><table><tr data-sku="A1" data-in="1"><td class="ds">One</td></tr></table><h3>Group</h3><table><tr data-sku="A2" data-in="1"><td class="ds">Two</td></tr></table></div></div><div id="tab-10" class="r-tabs-panel"><table><tr data-sku="X9" data-in="1"><td class="ds">Other</td></tr></table></div>';
    ok(C.parseKitPage(two).replacement.map((x) => x.s).join() === 'A1,A2', 'a parts tab split into several tables is read to its end, and stops at the next tab');
    ok(C.parseReply('See the sheet.\n[[docs]]').docs === true && C.parseReply('x').docs === false, '[[docs]] marker is read and removed');
  }
  // ---- Help & FAQ page wording, and sale mode ----
  {
    const faqHtml = '<section id="frcq-coupons"><h2>Coupons</h2><details class="frcq-cpn"><summary>Where do I find coupon codes?</summary><div class="frcq-a"><p>All current codes are on our <a href="/c.html">Discount Coupons</a> page.</p></div></details>' +
      '<details><summary>Do you price match?</summary><div class="frcq-a"><p>We will consider matching a price from a mainstream store.</p></div></details>' +
      '<details><summary>How do I track my order?</summary><div class="frcq-a"><p>When your order ships, tracking information is emailed to you.</p></div></details></section>';
    const faq = C.parseFaq(faqHtml);
    ok(faq.length === 3 && faq[0].cpn === true && faq[1].cpn === false && /Discount Coupons page/.test(faq[0].a), 'Help page: questions and answers are read, coupon entries are flagged');
    const p1 = C.runTool('store_policy', { topic: 'pricematch', question: 'do you price match amain' }, E, null, { faq });
    ok(p1.help_page && /price match/i.test(p1.help_page[0].question), 'store_policy: returns the matching Help page answer');
    const p2 = C.runTool('store_policy', { question: 'how can I track my order' }, E, null, { faq });
    ok(!p2.error && /track/i.test(p2.help_page[0].question), 'store_policy: a question alone is enough when the Help page covers it');
    ok(C.runTool('store_policy', { topic: 'nope' }, E, null, { faq }).error, 'store_policy: unknown topic with nothing on the Help page is an error');
    ok(C.saleInfo() === null && /every month/.test(C.topicText(C.topics.find((t) => t.id === 'coupons')).join(' ')), 'no sale: coupon answer talks about monthly codes');
    C._set({ sale: { id: 'blackfriday', name: 'Black Friday Sale' } });
    const sp = C.runTool('store_policy', { topic: 'coupons', question: 'where are the coupon codes' }, E, null, { faq });
    ok(/Black Friday Sale/.test(sp.text[0]) && /paused/.test(sp.text[1]) && /no code/.test(sp.text[0]), 'sale on: coupon answer says the sale applies at checkout and codes are paused');
    ok(sp.sale_now && (!sp.help_page || !sp.help_page.some((h) => /coupon codes/i.test(h.question))), 'sale on: the Help page coupon answers are left out and the AI is told not to offer codes');
    ok(sp.links.indexOf('coupons') < 0 && sp.links.indexOf('clearance') >= 0, 'sale on: no coupons button (codes are paused), clearance button stays');
    C._set({ sale: { id: 'holiday', name: 'Holiday Sale' } });
    const T = (id) => C.topics.find((t) => t.id === id), when = (iso, id) => C.topicText(T(id || 'sale'), new Date(iso)).join(' ');
    ok(/Holiday Sale\*\* runs through \*\*December 31\*\*: 15% off, excluding kits and electronics, and 10% off most kits and electronics\./.test(when('2026-12-26T21:00:00Z')) && /December 31/.test(when('2026-12-26T21:00:00Z', 'coupons')), 'holiday sale: end date and discounts, in both the sale and the coupons answers');
    ok(/runs through/.test(when('2027-01-01T05:59:00Z')) && !/runs through|15%/.test(when('2027-01-01T06:01:00Z')) && /was scheduled/.test(when('2027-01-01T06:01:00Z')), 'holiday sale: the date and discounts stop at midnight Central after December 31');
    ok(!/15%|December 31/.test(when('2027-12-05T18:00:00Z')) || /was scheduled/.test(when('2027-12-05T18:00:00Z')), 'next year: old discounts are not repeated');
    ok(T('sale') && C.runTool('store_policy', { topic: 'sale' }, E, null, { faq }).links.join() === 'clearance', 'holiday sale: no coupons button on the sale answer');
    C._set({ sale: { id: 'blackfriday', name: 'Black Friday Sale' } });
    ok(/do not have its end date/.test(C.runTool('store_policy', { topic: 'sale' }, E, null, { faq }).sale_now), 'a sale with no date on file: the AI is told it has none');
    C._set({ sale: null });
    ok(/no store-wide sale/.test(when('2027-02-01T18:00:00Z')) && !C.runTool('store_policy', { topic: 'sale' }, E, null, { faq }).sale_now, 'no sale: says so');
    ['when does the holiday sale end?', 'when does the sale end', 'how long does the sale last', 'is the sale still going on', 'is the sale over', 'when is the sale over?', 'sale end date', 'how long is the holiday sale', 'any sales right now?', 'whats on sale', 'what is the christmas sale', 'does the sale run through new years'].forEach((x) => ok(C.route(x).kind === 'topic' && C.route(x).id === 'sale', 'sale question: ' + x));
    [['if something is sold out during the sale can i get the sale price', 'saleprice'], ['do you have a military discount', 'military'], ['any coupon codes?', 'coupons'], ['are you open christmas eve', 'contact'], ['can i return a part after the sale ends', 'returns']].forEach(([x, id]) => ok(C.route(x).id === id, x + ' -> ' + id + ' (got ' + C.route(x).id + ')'));
    ok(C.route('TKR9616 on sale').kind === 'search' && C.route('tekno shock tower').kind === 'search', 'part searches still search');
    const nl = C.runTool('kit_parts', { kit: 'Team Corally Syncro 4', part: 'standoffs' }, E, require('../site/manuals.json'));
    ok(nl.no_parts_list && /Never list or show parts made for another car/.test(nl.advice), 'a car we have no list for: no other-brand parts');
    ok(/Never list or show parts made for another car/.test(C.runTool('search_parts', { query: 'shock standoff', vehicle: 'Corally Syncro 4' }, E).vehicle_note), 'search with an unknown car carries the same rule');
    ok(C.runTool('store_policy', { topic: 'coupons' }, E, null, { faq }).links.indexOf('coupons') >= 0, 'no sale: the coupons button is back');
  }
  {
    const dh = C.docsHtml({ manual: '/m.pdf', url: '/kit.html', sheets: [{ title: 'Click for Blank Setup Sheet RC10B7.1 Team Kit', url: '/blank.pdf' }, { title: 'Team Associated Factory Kit Setup', url: '/factory.pdf' }, { title: 'Chad Due', url: '/chad.pdf' }, { title: 'Another Driver', url: '/x.pdf' }] });
    const order = ['/m.pdf', '/factory.pdf', '/chad.pdf', '/x.pdf'].map((u) => dh.indexOf(u));
    ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])) && dh.indexOf('/blank.pdf') < 0 && /All setup sheets/.test(dh), 'setup sheet buttons: factory sheet first, driver sheets next, blank sheet drops to the full list');
    const tkPage = '<div id="tab-8"><div class="frc-setup-sheets"><a href="/assets/images/blank.pdf">Click for Blank Setup Sheet EB410.2</a><a href="/assets/images/FRC-Tekno-EB410.2-Jared-Wiggins-Base-Setup-2019-11.jpg" style="x"><span style="a">&#128221; Jared Wiggins</span><span style="b">Base Setup &middot; Nov 2019</span><span style="c">Factory base setup</span></a><a href="/assets/images/FRC-Tekno-EB410.2-Tyler-Hooks-Black-Carpet-2022-03.jpg"><span>&#128221; Tyler Hooks</span><span>Black Carpet &middot; Mar 2022</span><span>Black carpet</span></a><a href="/assets/images/FRC-Tekno-EB410.2-Tyler-Hooks-JC-Nationals-2021-10.jpg"><span>Tyler Hooks</span><span>JC Nationals &middot; Oct 2021</span></a></div></div><div class="r-tabs-panel"><a href="/assets/images/photo.jpg">photo</a></div>';
    const tk = C.parseKitPage(tkPage);
    ok(tk.sheets.length === 4 && tk.sheets[2].title === 'Tyler Hooks, Black Carpet, Mar 2022' && /Black-Carpet-2022-03\.jpg$/.test(tk.sheets[2].url) && tk.sheets[1].title === 'Jared Wiggins, Base Setup, Nov 2019' && !tk.manual, 'kit page: image setup sheets are read, with the driver and event lines as the title; images outside the sheets tab are ignored');
    const dk = C.docsHtml({ manual: '/m.pdf', url: '/kit.html', sheets: tk.sheets }, [{ driver: 'Tyler Hooks', date: '3/2022' }]);
    ok(dk.indexOf('Black-Carpet-2022-03.jpg') > 0 && dk.indexOf('Black-Carpet-2022-03.jpg') < dk.indexOf('Base-Setup-2019-11.jpg') && />Tyler Hooks, Black Carpet, Mar 2022 \(image\)</.test(dk) && C.sheetFor(tk.sheets[3], [{ driver: 'Tyler Hooks', date: '3/2022' }]) === 1 && C.sheetFor(tk.sheets[1], [{ driver: 'Tyler Hooks', date: '3/2022' }]) === 0 && C.sheetFor({ url: '/assets/images/FRC-Tekno-SCT410SL-John-Bernard-2023-04.jpg' }, [{ driver: 'John Bernard Jr.', date: '4/2023' }]) === 2, 'setup sheet buttons: the sheet for the driver setup just given comes first and image sheets are labeled as images');
    const dk2 = C.docsHtml({ manual: '/m.pdf', url: '/kit.html', sheets: tk.sheets }, [{ driver: 'Tyler Hooks', date: '10/2021' }, { driver: 'Tyler Hooks', date: '3/2022' }]);
    ok(dk2.indexOf('JC-Nationals-2021-10.jpg') > 0 && dk2.indexOf('JC-Nationals-2021-10.jpg') < dk2.indexOf('Black-Carpet-2022-03.jpg'), 'setup sheet buttons: with two driver setups given, the first one named gets the first button');
    const dh2 = C.docsHtml({ manual: '', url: '/kit.html', sheets: [{ title: 'Click for Blank Setup Sheet RC10B7.1 Team Kit', url: '/blank.pdf' }] });
    ok(/>Blank Setup Sheet RC10B7\.1 Team Kit \(PDF\)</.test(dh2) && !/Click for/.test(dh2), 'setup sheet buttons: "Click for" link wording is tidied');
  }
  {
    // Kits with no "Kit" in the name (HB Racing), edition words, and one-letter version differences.
    const E2 = { items: E.items.concat([
      { s: 'HBS204576', n: 'HB Racing E8T Evo3 1/8th Competition Electric Truggy', p: 659.99, u: 'x.html' },
      { s: 'HBS204850', n: 'HB Racing D8 World Spec 1/8 Competition Nitro Buggy (Without Bodyshell)', p: 744.99, u: 'y.html' },
      { s: 'HBS204900', n: 'HB Racing D8 RS 1/8 Competition Nitro Buggy (Without Bodyshell)', p: 719.99, u: 'z.html' },
      { s: 'HBS204657', n: 'HB Racing Chassis (E8T Evo3)', p: 178.5, u: 'c.html' }
    ]), veh: E.veh };
    const fk = (t) => { const k = C.findKitItem(E2, null, t); return k ? k.s : null; };
    ok(fk('E8T Evo3') === 'HBS204576' && fk('hb racing d8 world spec') === 'HBS204850' && fk('D8 RS') === 'HBS204900', 'kit match: HB Racing kits with no "Kit" in the name are found');
    ok(fk('D819') === null && fk('chassis') === null, 'kit match: a vehicle we sell no kit for, and plain parts, still match nothing');
    ok(fk('B74.2D') === 'ASC90045', 'kit match: edition words like CE do not block the match');
    ok(fk('RC8B4.1') === 'ASC80950' && fk('B7.1') === 'ASC90046' && fk('B7.1D') === 'ASC90047' && fk('B7') === null, 'kit match: the electric version of the same model is accepted; other near misses are not');
    ok(fk('MBX8') === null && fk('MBX8T') === null, 'kit match: MBX8 never borrows the MBX8R page');
  }
  {
    // Order lookup answers.
    const shipped = C.orderResultHtml({ found: true, order: 'FRC23579', placed: '2026-11-25', status: 'shipped', method: 'UPS Ground', shipments: [{ method: 'UPS Ground', tracking: '1Z999AA10123456784', shipped: '2026-11-26' }] });
    ok(/Order FRC23579/.test(shipped) && /placed Nov 25/.test(shipped) && /Shipped Nov 26, UPS Ground/.test(shipped) && /ups\.com\/track\?tracknum=1Z999AA10123456784/.test(shipped), 'order lookup: a shipped order shows the ship date, method and a tracking link');
    const sh = { found: true, order: 'FRC9', placed: '2026-10-30', status: 'shipped', shipments: [{ method: 'USPS - Ground Advantage', tracking: '9434650106151167776386', shipped: '2026-11-01' }] };
    ok(!/can take a day/.test(C.orderResultHtml(sh, null, Date.parse('2026-11-27T22:00:00Z'))) && /can take a day/.test(C.orderResultHtml(sh, null, Date.parse('2026-11-02T22:00:00Z'))) && /tools\.usps\.com/.test(C.orderResultHtml(sh)), 'order lookup: the "tracking can take a day" note shows only for a box shipped in the last few days');
    const two = C.orderResultHtml({ found: true, order: 'FRC1', placed: '2026-11-20', status: 'partial', shipments: [{ method: 'USPS Ground Advantage', tracking: '9400111899223344556677', shipped: '2026-11-21' }, { method: 'Supplier', tracking: 'ABC123', shipped: '2026-11-22' }] });
    ok(/Box 1: Shipped Nov 21/.test(two) && /tools\.usps\.com/.test(two) && /Box 2: Shipped Nov 22/.test(two) && /Tracking: ABC123/.test(two) && /rest ships separately/.test(two), 'order lookup: two boxes are listed apart; an unknown carrier shows the number without a guessed link');
    ok(/has not shipped yet/.test(C.orderResultHtml({ found: true, order: 'FRC2', placed: '2026-11-26', status: 'new', shipments: [] })) && /marked for pickup/.test(C.orderResultHtml({ found: true, order: 'FRC3', status: 'processing', pickup: true, shipments: [] })), 'order lookup: not shipped yet, and pickup orders, each get their own wording');
    const nf = C.orderResultHtml({ found: false });
    ok(/could not find an order with that number and email/.test(nf) && /708-737-7615/.test(nf) && /lot of tries/.test(C.orderResultHtml(null, 'busy')) && /not available right now/.test(C.orderResultHtml(null, 'error')), 'order lookup: not found, too many tries and outages all point to the phone');
    ok(/cancelled/.test(C.orderResultHtml({ found: true, order: 'FRC4', status: 'cancelled', shipments: [] })) && /person needs to check/.test(C.orderResultHtml({ found: true, order: 'FRC5', status: 'other', shipments: [] })), 'order lookup: cancelled and unusual statuses are handled');
    ok(C.trackUrl('FedEx Home Delivery', '123456789012').indexOf('fedex.com') > 0 && C.trackUrl('', '123456789012345').indexOf('fedex.com') > 0 && C.trackUrl('Canada Post Expedited', '1234567890123456').indexOf('canadapost') > 0 && C.trackUrl('Truck', 'X1') === '', 'order lookup: tracking links for UPS, USPS, FedEx and Canada Post only');
    const pr = C.parseReply('Tracking emails come from us.\n[[order]]\n[[link: account]]');
    ok(pr.order === true && pr.links[0] === 'account' && pr.body.indexOf('[[') < 0, 'order lookup: the AI can show the Look up my order button with [[order]]');
  }
  {
    const kit = (q) => { const it = C.findKitItem(E, C.findVehicles(E, q).pick, q); return it ? it.s : null; };
    ok(kit('RC8B4.2e (electric)') === 'ASC80955' && kit('RC8B4.2e electric buggy') === 'ASC80955' && kit('rc8b4.2e team kit') === 'ASC80955' && kit('team driver setup for dirt RC8B4.2e') === 'ASC80955', 'kit matching: extra words around the model name still find the electric RC8B4.2e');
    ok(kit('RC8B4.2 nitro') === 'ASC80954' && kit('RC8B4.2 electric') === 'ASC80955' && kit('RC8B4.2') === 'ASC80954' && kit('MBX8R electric') === 'MUGE2028' && kit('MBX8R nitro') === 'MUGE2027' && kit('MBX8TR electric truggy') === 'MUGE2030', 'kit matching: electric or nitro in the question picks the right version of a model');
    ok(kit('EB48 2.2 electric buggy') === 'TKR9005' && kit('D8 RS nitro buggy') === 'HBS204900' && kit('my T7 truck') === 'ASC70005' && kit('MBX8') === null && kit('EB410') === null && kit('B7') === null, 'kit matching: extra words are tolerated, but a different model (MBX8, EB410, B7) still never matches');
  }
  ok(C.route('what shock oil for my b7 on carpet').kind !== 'smalltalk', 'setup questions are not small talk');
  ok(C.topics.find((t) => t.id === 'setup').soft === true && C.topics.find((t) => t.id === 'fitment').soft === true, 'setup and fitment are soft topics (the AI answers them when it is on)');
  ok(!/rewards points/.test(text('returns')) && /Add New RMA/.test(text('returns')), 'returns: RMA steps, no rewards points');
  ok(/Apple Pay/.test(text('payment')) && /affirm\.com\/lenders/.test(text('payment')), 'payment: current list and the Affirm disclosure');

  const pr = C.parseReply('Front is **TKR9616**.\n\n[[show: tkr9616, TKR9430B, TKR9616]]\n[[call]]\n[[link: returns]] [[link: nope]]');
  ok(pr.skus.join() === 'TKR9616,TKR9430B', 'parseReply collects unique SKUs');
  ok(pr.call === true && pr.links.join() === 'returns', 'parseReply reads call and known link markers');
  ok(!/\[\[/.test(pr.body), 'parseReply removes every marker from the text');
  ok(C.parseReply('Carpet is high grip.\n\n(Checked with tools: kit_docs T7)\n[[docs]]').body === 'Carpet is high grip.' && C.parseReply('It fits (checked with the manual).').body === 'It fits (checked with the manual).', 'parseReply hides our own history notes and leaves normal brackets alone');
  ok(C.parseReply('x [[show: TKR1001,TKR1002,TKR1003,TKR1004,TKR1005,TKR1006,TKR1007,TKR1008]]').skus.length === 6, 'at most 6 products are shown');
  const md = C.mdHtml('Hello <b>x</b>\n- one\n- two');
  ok(!/<b>x/.test(md) && /<ul/.test(md) && /&lt;b&gt;/.test(md), 'mdHtml escapes HTML and builds bullet lists');

  const at = (iso) => C.statusLine(new Date(iso));
  ok(at('2026-11-05T18:00:00Z').open === true && /5:00 PM/.test(at('2026-11-05T18:00:00Z').text), 'Thursday noon Central: phones open');
  ok(at('2026-11-05T07:00:00Z').open === false && /opens 8:00 AM Central/.test(at('2026-11-05T07:00:00Z').text) && !/tomorrow|Mon/.test(at('2026-11-05T07:00:00Z').text), 'Thursday 1 AM Central: opens at 8:00 AM today');
  ok(/tomorrow/.test(at('2026-11-05T23:30:00Z').text), 'Thursday evening: opens tomorrow');
  ok(/Mon/.test(at('2026-11-07T18:00:00Z').text), 'Saturday: opens Monday');
  // Phones closed on holidays.
  const line = (iso) => C.openLine(new Date(iso));
  ok(at('2026-12-25T18:00:00Z').open === false && /opens Mon 8:00/.test(at('2026-12-25T18:00:00Z').text) && /closed today \(Christmas Day\)/.test(line('2026-12-25T18:00:00Z')), 'Christmas at noon: closed, opens Monday');
  ok(at('2027-01-01T18:00:00Z').open === false && /New Year/.test(line('2027-01-01T18:00:00Z')), 'New Year’s Day: closed');
  ok(/open right now.*closed Fri 12\/25 \(Christmas Day\)/.test(line('2026-12-23T18:00:00Z')), 'two days before Christmas: open now, and says Christmas is closed');
  ok(/closed tomorrow \(Christmas Day\)/.test(line('2026-12-24T18:00:00Z')) && !/will be closed/.test(line('2026-12-10T18:00:00Z')), 'the day before says tomorrow; two weeks before says nothing extra');
  [['2027-05-31', 'Memorial Day'], ['2027-07-04', 'July 4th'], ['2027-09-06', 'Labor Day'], ['2027-11-25', 'Thanksgiving'], ['2028-05-29', 'Memorial Day'], ['2028-09-04', 'Labor Day'], ['2028-11-23', 'Thanksgiving'], ['2026-11-26', 'Thanksgiving']].forEach(([d, name]) =>
    ok(at(d + 'T18:00:00Z').open === false && C.closedSoon(new Date(d + 'T18:00:00Z'), 0, 0) === 'today (' + name + ')', d + ' is ' + name));
  ['2027-05-24', '2027-09-13', '2027-11-18', '2028-11-30', '2026-12-28'].forEach((d) => ok(at(d + 'T18:00:00Z').open === true, d + ' is a normal work day'));
  ok(/opens Tue 8:00/.test(at('2027-05-29T18:00:00Z').text) && /opens Tue 8:00/.test(at('2027-05-30T18:00:00Z').text), 'the weekend before Memorial Day: opens Tuesday');
  ok(/closedDays|Closed New Year/.test(text('contact')) && ['are you open on christmas', 'open new years day?', 'are you closed on thanksgiving'].every((x) => C.route(x).id === 'contact'), 'holiday questions get the hours answer');
}

// Oils: one scale across brands, the store's brand order, and never a weight read off a part number.
{
  const of = (inp) => C.oilFinder(E, inp);
  ok(C.wtToCst('associated', 30) === 350 && C.wtToCst('associated', 32.5) === 388 && C.wtToCst('associated', 35) === 425 && C.wtToCst('associated', 50) === 650, 'oils: Team Associated WT chart (30 = 350, 32.5 = 388, 35 = 425 CST)');
  ok(C.wtToCst('xtr', 32.5) === 375 && C.wtToCst('xtr', 35) === 400 && C.wtToCst('xtr', 55) === 700 && C.wtToCst('xtr', 52.5) === 675, 'oils: XTR WT chart is its own (35 = 400 CST), and 52.5 is read between 50 and 55');
  ok(C.cstToWt('associated', 350) === 30 && C.cstToWt('associated', 375) === 31.5 && C.wtToCst('associated', 100) === null, 'oils: CST back to Team Associated WT, and nothing past the end of the chart');
  const info = (sku) => C.oilInfo(E, data.items.find((it) => it.s === sku));
  ok(info('XTR325').wt === 32.5 && info('XTR325').cst === 375 && /^32\.5 WT/.test(info('XTR325').rating), 'oils: XTR325 is 32.5 WT (about 375 CST), not 25');
  ok(info('XTR525').wt === 52.5 && info('XTR55').wt === 55 && info('XTR55').cst === 700, 'oils: XTR525 is 52.5 WT and XTR55 is 55 WT');
  ok(info('PTOSHOCKOIL350CST').cst === 350 && info('FP0350').cst === 350 && info('FP0350').rating === '350 CPS' && info('MUGB0315B').cst === 350 && info('MUGB0315B').rating === '#350', 'oils: PT CST, Flash Point CPS and Mugen # all read as the same 350');
  ok(info('PTODIFFOIL2.5K').cst === 2500 && info('FP01000000').cst === 1000000 && info('MUGB0317C').cst === 10000 && info('XTR3K').cst === 3000 && info('PTODIFFOIL7K').kind === 'diff', 'oils: diff oil ratings (2.5K, 1,000,000 CPS, #10,000, 3000 CST)');
  ok(info('PTOPTDIFFCLEANER') === null && info('ASC1105') === null && info('TKR6252') === null, 'oils: cleaners, lubes and other parts are not oils');
  ok([info('PTOSHOCKOIL350CST'), info('FP0350'), info('XTR325'), info('MUGB0315B')].map((o) => o.rank).join() === '0,1,2,3', 'oils: brand order is PT Racing, Flash Point, XTR, Mugen');
  let r = of({ kind: 'shock', from: '30wt', to: '35wt' });
  ok(/350 to 425 CST/.test(r.asked) && r.oils.every((o) => o.cst >= 346 && o.cst <= 430 && o.in_stock), 'oil_finder: 30 to 35 WT returns only in-stock oils from 350 to 425 CST');
  ok(!r.oils.some((o) => o.sku === 'XTR525' || o.sku === 'XTR55') && r.oils.some((o) => o.sku === 'XTR325'), 'oil_finder: the 52.5 and 55 WT oils are not offered for a 30 to 35 WT answer; the 32.5 WT is');
  const brands = r.oils.map((o) => o.brand), firstOf = (re) => brands.findIndex((b) => re.test(b));
  ok(firstOf(/^PT/) === 0 && firstOf(/Flash/) > firstOf(/^PT/) && firstOf(/XTR/) > firstOf(/Flash/) && firstOf(/Mugen/) > firstOf(/XTR/), 'oil_finder: PT Racing first, then Flash Point, then XTR, Mugen last');
  ok(r.show_first.join() === 'PTOSHOCKOIL350CST,PTOSHOCKOIL425CST,FP0350,FP0425', 'oil_finder: shows the low and high end from the two preferred brands');
  ok(r.oils.find((o) => o.sku === 'PTOSHOCKOIL350CST').same_as === 'about 30 WT on the Team Associated scale' && /31\.5 WT/.test(r.oils.find((o) => o.sku === 'XTR325').same_as), 'oil_finder: each oil says what it equals in Team Associated WT');
  r = of({ kind: 'shock', from: '25wt', to: '30wt' });
  ok(/275 to 350 CST/.test(r.asked) && r.oils.every((o) => o.cst >= 272 && o.cst <= 354), 'oil_finder: the rear range (25 to 30 WT) is 275 to 350 CST');
  r = of({ kind: 'shock', from: '#550' });
  ok(r.oils[0].sku === 'PTOSHOCKOIL550CST' && r.oils[0].versus_asked === 'exact' && r.show_first.join() === 'PTOSHOCKOIL550CST,FP0550', 'oil_finder: a Mugen #550 matches the 550 CST oils from the preferred brands');
  r = of({ kind: 'shock', from: '35wt', scale: 'xtr' });
  ok(/XTR scale, which is 400 CST/.test(r.asked) && r.oils[0].cst === 400, 'oil_finder: a WT on the XTR chart converts with the XTR chart');
  r = of({ kind: 'diff', from: '7k', to: '10k' });
  ok(r.oils.every((o) => o.cst >= 6900 && o.cst <= 10100) && r.oils[0].sku === 'PTODIFFOIL7K' && !r.oils[0].same_as, 'oil_finder: diff oils by range, no WT on diff oils');
  r = of({ kind: 'diff', from: '150000' });
  ok(r.nothing_in_range && r.oils.some((o) => o.versus_asked === 'thinner than asked') && r.oils.some((o) => o.versus_asked === 'thicker than asked'), 'oil_finder: nothing in range gives the closest thinner and thicker oils');
  ok(of({ kind: 'shock', from: 'heavy' }).error && of({ kind: 'shock', from: '100wt' }).error, 'oil_finder: no number, or a WT past the chart, is an error and not a guess');
  ok(info('PTOSHOCKOIL400CST').size === '4 oz (118 ml)' && info('PTODIFFOIL7K').size === '2 oz (59 ml)' && info('FP0400').size === '75 ml (2.5 oz)' && info('FP07000').size === '75 ml (2.5 oz)' && info('MUGB0316B').size === '50 ml (1.7 oz)' && info('MUGB0317C').size === '50 ml (1.7 oz)', 'oils: bottle sizes (PT shock 4 oz, PT diff 2 oz, Flash Point 75 ml, Mugen 50 ml)');
  ok(info('XTR325').size === '200 ml (6.8 oz)' && info('XTR3K').size === '100 ml (3.4 oz)', 'oils: XTR sizes come from the product name (200 ml shock, 100 ml diff)');
  r = of({ kind: 'shock', from: '400cst' });
  const pt4 = r.oils.find((o) => o.sku === 'PTOSHOCKOIL400CST'), fp4 = r.oils.find((o) => o.sku === 'FP0400');
  ok(pt4.size === '4 oz (118 ml)' && pt4.per_oz === '$' + (pt4.price / (118 / 29.57)).toFixed(2) + ' per oz' && fp4.size === '75 ml (2.5 oz)' && /bottle size/.test(r.how_to_answer), 'oil_finder: every oil carries its bottle size and price per ounce');
  const sp = C.runTool('search_parts', { query: 'shock oil' }, E, null);
  ok(sp.oil_note && /CST$/.test(sp.results[0].rating) && /^PT/.test(sp.results[0].name) && sp.results.every((x) => x.in_stock), 'search: an oil search lists in-stock oils in the store order, each with its rating');
  ok(!C.runTool('search_parts', { query: 'tkr6252' }, E, null).oil_note, 'search: other searches are left alone');
}


// The optional note after a thumbs down.
{
  const f = C.commentFormHtml('a1b2c3d4e5f60718293a');
  ok(/data-fid="a1b2c3d4e5f60718293a"/.test(f) && /maxlength="200"/.test(f) && /name="website"[^>]*tabindex="-1"/.test(f) && /Only our team sees this/.test(f) && /frcc-fbsend/.test(f) && !/frcc-chip/.test(f), 'thumbs-down note: optional box, 200 characters, hidden trap field, says who sees it');
}

// Specs from our own product pages (search_parts with specs: "yes"). The page shape copies the live store's product page:
// a short description above the price and the full one in the Description tab (#tab-1), both with itemprop="description".
const specTests = (async () => {
  const page = '<html><body><div class="short-description" itemprop="description">Short blurb: 0.08 sec and 535 oz-in at 7.4V.</div>' +
    '<ul class="r-tabs-nav"><li><a href="#tab-1">Description</a></li><li><a href="#tab-4">Customer Reviews</a></li></ul>' +
    '<div id="tab-1"><div class="item" itemprop="description"><p>ProTek RC 170SBL Black Label servo. Part number PTK170SBL.</p>' +
    '<p><strong>Features</strong></p><ul><li>High voltage circuitry</li><li>0.08 transit speed, and 535 oz-in of torque @ 7.4V</li></ul>' +
    '<p><strong>Specifications</strong></p><ul><li>Operating Voltage: 4.8V - 7.4V</li><li>Operating Temperature: 14&deg; to 140&deg; F</li><li>Output Shaft: 25 Tooth</li><li>Weight: 72g</li></ul></div></div>' +
    '<div id="tab-4" class="r-tabs-panel"><div class="review-longDesc" itemprop="description">Great servo, 10/10</div></div></body></html>';
  const ps = C.parseSpecs(page);
  ok(/Operating Voltage: 4\.8V - 7\.4V/.test(ps) && /Output Shaft: 25 Tooth/.test(ps) && /14° to 140° F/.test(ps), 'specs: the Description tab is read, one spec per line, entities decoded: ' + JSON.stringify(ps));
  ok(!/Short blurb/.test(ps) && !/Great servo/.test(ps), 'specs: the short description and customer reviews are left out');
  ok(ps.split('\n').indexOf('- Output Shaft: 25 Tooth') >= 0, 'specs: list items keep their own line');
  ok(/Short blurb/.test(C.parseSpecs('<div class="short-description" itemprop="description">Short blurb</div>')), 'specs: with no Description tab the short description is used');
  // Entities keep their meaning (12/11 review): ranges and sizes must not lose the dash or the x.
  ok(C.parseSpecs('<div id="tab-1"><div itemprop="description"><ul><li>Voltage: 6.0V&ndash;8.4V</li><li>Size: 40&times;20&times;38mm</li><li>Range: 4.8V&#8211;7.4V &lt;5%</li></ul></div></div>') === '- Voltage: 6.0V-8.4V\n- Size: 40x20x38mm\n- Range: 4.8V-7.4V <5%', 'specs: dashes, x and < in specs are kept, not dropped');
  // Customer reviews are never read as our specs, whatever the page layout.
  ok(C.parseSpecs('<div id="tab-1"><p>See manual</p></div><div id="tab-4"><div itemprop="review"><div itemprop="description">Great servo, runs 8.4V fine!</div></div></div>') === 'See manual', 'specs: a Description tab with no description block is read as itself, never a review');
  ok(C.parseSpecs('<div itemprop="review"><div itemprop="description">Great servo</div></div>') === null, 'specs: a page with only a review has no specs to read');
  ok(C.parseSpecs('<div itemprop="description">Short blurb</div><div id="tab-1"><div itemprop="description">Weight: 55g</div><div class="related">Related</div></div>') === 'Weight: 55g', 'specs: with a Description tab, only its own description is read (not the short one, not related items)');
  ok(C.parseSpecs('<html>nothing here</html>') === null, 'specs: a page with no description is "could not read", not "no specs"');
  ok(C.parseSpecs('<div id="tab-1"><div class="item" itemprop="description">  </div></div>') === '', 'specs: an empty description gives empty text (page lists no specs)');
  const noTabs = '<div id="tab-1"><div class="item" itemprop="description">Arms (front)<br><div><br></div><div><span>Vehicle Compatibility</span></div><ul><li>Fits the MT48 2.0</li></ul></div></div><div class="related">Related Items Steering Posts $14.99 Add To Cart</div><div>Sign up for our free newsletter</div>';
  const nt = C.parseSpecs(noTabs);
  ok(/Fits the MT48 2\.0/.test(nt) && /Vehicle Compatibility/.test(nt) && !/Related Items|newsletter|Add To Cart/.test(nt), 'specs: reading stops where the description itself ends: ' + JSON.stringify(nt));
  const long = '<div id="tab-1"><div itemprop="description"><p>' + 'Intro words here. '.repeat(200) + '</p><p>Specifications</p><ul><li>Output Shaft: 25 Tooth</li></ul></div></div>';
  const lp = C.parseSpecs(long);
  ok(lp.length <= 1900 && /Output Shaft: 25 Tooth/.test(lp) && /^Intro words/.test(lp), 'specs: a long page keeps its opening and the spec list');

  const urls = [];
  const realFetch = global.fetch;
  global.fetch = (u) => { urls.push(u); return Promise.resolve({ ok: true, text: () => Promise.resolve(page) }); };
  try {
    const r = await C.runToolAsync('search_parts', { query: 'PTK170SBL', specs: 'yes' });
    const top = r.results && r.results[0];
    ok(top && top.sku === 'PTK170SBL' && /Output Shaft: 25 Tooth/.test(top.page_specs || '') && /Description tab/.test(r.specs_note || ''), 'specs: search_parts with specs reads the product page: ' + JSON.stringify(r).slice(0, 300));
    ok(urls.length === 1 && /^\/[^/]/.test(urls[0]), 'specs: an exact part number reads only that one product page: ' + JSON.stringify(urls));
    ok(r.results.slice(1).every((x) => x.page_specs === undefined && x.page_specs_error === undefined), 'specs: other results carry no specs when the part number was exact');
    ok(/whose sku or name is the product the customer asked about/.test(r.specs_note) && /never say the page does not list the spec/.test(r.specs_note), 'specs: the note says to use only the asked-about product and not to call an unread page "no specs"');
    const rn = await C.runToolAsync('search_parts', { query: 'protek servo', specs: 'yes' });
    const read = (rn.results || []).filter((x) => x.page_specs !== undefined || x.page_specs_error !== undefined).length;
    ok(read >= 1 && read <= 3 && urls.length <= 4 && urls.every((u) => /^\/[^/]/.test(u)), 'specs: a name search reads only our own pages, at most 3: ' + JSON.stringify(urls));
    const n0 = urls.length;
    const r2 = await C.runToolAsync('search_parts', { query: 'PTK170SBL' });
    ok(r2.results && r2.results[0] && r2.results[0].page_specs === undefined && !r2.specs_note && urls.length === n0, 'specs: a plain search reads no pages');
    await C.runToolAsync('search_parts', { query: 'PTK170SBL', specs: 'yes' });
    ok(urls.length === n0, 'specs: a page already read is not fetched again');
    global.fetch = () => Promise.resolve({ ok: false, text: () => Promise.resolve('') });
    const r3 = await C.runToolAsync('search_parts', { query: 'HW30113400', specs: 'yes' });
    ok(r3.results && r3.results.length && r3.results[0].page_specs === undefined && /could not read/.test(r3.results[0].page_specs_error || ''), 'specs: a page that fails gives page_specs_error, never empty specs: ' + JSON.stringify(r3.results && r3.results[0]).slice(0, 200));
    global.fetch = (u) => { urls.push(u); return Promise.resolve({ ok: true, text: () => Promise.resolve(page) }); };
    const nA = urls.length;
    const r4 = await C.runToolAsync('search_parts', { query: 'HW30113400', specs: 'yes' });
    ok(urls.length === nA + 1 && typeof r4.results[0].page_specs === 'string' && !r4.results[0].page_specs_error, 'specs: a failed page is tried again next time, not kept as failed');
  } finally { global.fetch = realFetch; }
})();

specTests.then(() => {
  console.log(n + ' checks, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
}, (e) => { console.error(e); process.exit(1); });
