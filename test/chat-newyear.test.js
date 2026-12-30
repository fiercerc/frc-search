// Checks for the New Year's Sale (January 1 to 10, 2027) in the chat: the dates by look and by hour, codes, and that no answer
// names it before the New Year look is up. Run: node test/chat-newyear.test.js
const path = require('path');
global.window = global;
require(path.resolve(__dirname, '../data/frc-index.js'));
const S = require('../site/frc-search.js');
const C = require('../site/frc-chat.js');

let fails = 0, n = 0;
function ok(cond, msg) { n++; if (!cond) { fails++; console.error('FAIL: ' + msg); } }
const E = new S.Engine(global.FRCS_INDEX), faq = C.parseFaq('');
const when = (iso, id) => C.topicText(C.topics.find((t) => t.id === (id || 'sale')), new Date(iso)).join(' ');
C._set({ sale: { id: 'holiday', name: 'Holiday Sale' } });

// New Year's Sale: January 1 to 10. The look can go up the evening before, while the Holiday discounts still run.
ok(when('2027-01-01T03:00:00Z').indexOf('New Year') < 0, 'holiday look on Dec 31, 9 PM: only the Holiday Sale');
C._set({ sale: null });
const doc = global.document, at = (iso, f) => { const D = Date; global.Date = class extends D { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new D(iso).getTime(); } }; try { return f(); } finally { global.Date = D; } };
const skin = (k) => { global.document = { body: { className: 'home-page group0 frc2026 f26-sk-' + k } }; };
const told = (iso, id) => at(iso, () => C.runTool('store_policy', { topic: id || 'sale' }, E, null, { faq }).sale_now);
skin('everyday'); ok(C.saleInfo() === null, 'everyday look: no sale');
skin('holiday'); ok(C.saleInfo().name === 'Holiday Sale', 'holiday look: Holiday Sale');
skin('newyear'); ok(C.saleInfo().id === 'newyear' && C.saleInfo().name === 'New Year’s Sale', 'new year look: New Year’s Sale');
['2027-01-01T02:00:00Z', '2027-01-01T05:59:00Z'].forEach((iso) => ['sale', 'coupons'].forEach((id) => {
  const x = when(iso, id);
  ok(/Holiday Sale\*\* runs through \*\*December 31\*\*: 15% off/.test(x) && /New Year’s Sale\*\* starts \*\*January 1\*\* and runs through \*\*January 10\*\*: 15% off/.test(x) && /paused/.test(x), 'new year look before midnight: both sales, in order (' + iso + ' ' + id + ')');
}));
ok(/^Holiday Sale \(runs through December 31/.test(told('2027-01-01T02:00:00Z')) && /has not started yet/.test(told('2027-01-01T02:00:00Z')), 'new year look before midnight: the AI is told the new sale has not started');
['2027-01-01T06:00:00Z', '2027-01-11T05:59:00Z'].forEach((iso) => {
  ok(/New Year’s Sale\*\* runs through \*\*January 10\*\*: 15% off, excluding kits and electronics, and 10% off most kits and electronics\./.test(when(iso)) && !/Holiday/.test(when(iso)), 'new year sale on: ' + iso);
  ok(/^New Year’s Sale \(runs through January 10: 15%/.test(told(iso)) && !/Holiday|not started/.test(told(iso)), 'new year sale on, AI: ' + iso);
});
ok(/was scheduled through January 10/.test(when('2027-01-11T06:00:00Z')) && !/15%/.test(when('2027-01-11T06:00:00Z')), 'new year sale: date and discounts stop at midnight Central after January 10');
ok(/paused until the sale ends/.test(told('2027-01-05T18:00:00Z', 'coupons')) && /paused/.test(when('2027-01-05T18:00:00Z', 'coupons')), 'new year sale: codes are paused, in both answers');
ok(C.runTool('store_policy', { topic: 'coupons' }, E, null, { faq }).links.indexOf('coupons') < 0, 'new year look: no coupons button');
skin('everyday'); ok(/no store-wide sale/.test(when('2027-01-11T18:00:00Z')) && /every month/.test(when('2027-01-11T18:00:00Z', 'coupons')) && !told('2027-01-11T18:00:00Z'), 'everyday look: back to normal');
if (doc === undefined) delete global.document; else global.document = doc;
['is there a sale', 'when does it end', 'When does it end?', 'ok when is it over?', 'when does it end the sale', 'when does the sale start', "when does the new year's sale end?", 'new years sale', 'new year’s sale details'].forEach((x) => ok(C.route(x).id === 'sale', 'sale question: ' + x + ' (got ' + C.route(x).id + ')'));
['do kits get the discount', 'do you have a coupon code', 'does 100SAVE10 work', '100save10', 'can i use 550SAVE55'].forEach((x) => ok(C.route(x).id === 'coupons', 'coupon question: ' + x + ' (got ' + C.route(x).id + ')'));
['are you open new years day', 'are you closed on new year’s day'].forEach((x) => ok(C.route(x).id === 'contact', 'hours question: ' + x));
// Asked by name: the instant sale answer, and nothing about New Year's until the look switches (Pete, Dec 30)
const named = ['new years sale', 'is there a new years sale', 'are you having a new year sale?', 'do you have new year deals', 'do you have a new year’s day sale', 'new year sale 2027', 'any sales for the new year', 'will there be a sale after new years'];
named.forEach((x) => ok(C.route(x).kind === 'topic' && C.route(x).id === 'sale', 'new year question gets the sale answer: ' + x + ' (got ' + JSON.stringify(C.route(x)) + ')'));
['are you open new years day', 'are you open new year’s eve', 'is the sales desk open new years day'].forEach((x) => ok(C.route(x).id === 'contact', 'still the phone hours: ' + x + ' (got ' + C.route(x).id + ')'));
C._set({ sale: null });
['holiday', 'everyday'].forEach((k) => {
  skin(k);
  ['2026-12-30T18:00:00Z', '2027-01-01T05:59:00Z', '2027-01-01T06:20:00Z'].forEach((iso) => ['sale', 'coupons'].forEach((id) => {
    const o = at(iso, () => C.runTool('store_policy', { topic: id, question: 'is there a new years sale' }, E, null, { faq }));
    delete o.phones_closed; delete o.phones_now; // the phones are closed New Year’s Day, and may say so
    const all = when(iso, id) + JSON.stringify(o);
    ok(!/new year/i.test(all), k + ' look never names New Year, instant or to the AI: ' + iso + ' ' + id);
  }));
  ['We don’t have a New Year’s Sale posted.', 'No word on a New Year sale yet.', 'I have no details on New Year’s Day deals.', 'There may be a sale for the New Year.', 'our **New Year’s Sale** starts January 1'].forEach((x) => ok(C.namesEarlySale(x), k + ' look: caught in an AI answer: ' + x));
  ['Phones are closed New Year’s Day.', 'Orders placed on New Year’s Day ship January 2.', 'Our Holiday Sale runs through December 31.', 'We are closed on New Year’s Day. The Holiday Sale discount shows at checkout.'].forEach((x) => ok(!C.namesEarlySale(x), k + ' look: left alone: ' + x));
});
ok(/no details on any other or later sale/.test((skin('holiday'), told('2026-12-30T18:00:00Z'))), 'the AI is told not to guess about later sales');
skin('newyear'); ok(!C.namesEarlySale('Our New Year’s Sale runs through January 10.'), 'new year look: the AI may name the sale');
if (doc === undefined) delete global.document; else global.document = doc;

// Another topic that also mentions the sale keeps its own answer (Claude's review, Dec 30)
const own = {
  'military discount during new years sale': 'military', 'does the new years sale stack with military': 'military', 'is there a military discount on the holiday sale': 'military',
  'can i buy a gift card during the new year sale': 'giftcert', 'do gift certificates work with the new years sale': 'giftcert',
  'do you ship to canada during the new years sale': 'international', 'does the new year sale work in canada': 'international'
};
Object.keys(own).forEach((x) => ok(C.route(x).id === own[x], 'keeps its own answer: ' + x + ' (got ' + JSON.stringify(C.route(x)) + ')'));
['engine wont start after i got it on sale', 'my engine wont start, got it in the new years sale'].forEach((x) => ok(C.route(x).id !== 'sale', 'engine trouble is not a sale question: ' + x + ' (got ' + JSON.stringify(C.route(x)) + ')'));
['new years sale', 'is there a new years sale', 'are you having a new year sale?', 'do you have new year deals'].forEach((x) => ok(C.route(x).id === 'sale', 'still the sale answer: ' + x));

console.log(n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
