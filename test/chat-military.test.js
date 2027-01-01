// Military and Team Driver accounts: group price only. No sale discounts, no coupons, no free shipping (Pete, Jan 1 2027).
// Run: node test/chat-military.test.js
const path = require('path');
global.window = global;
require(path.resolve(__dirname, '../data/frc-index.js'));
const S = require('../site/frc-search.js');
const C = require('../site/frc-chat.js');
let fails = 0, n = 0;
function ok(cond, msg) { n++; if (!cond) { fails++; console.error('FAIL: ' + msg); } }
const E = new S.Engine(global.FRCS_INDEX), faq = C.parseFaq('');
const go = (id, list) => list.forEach((q) => { const r = C.route(q); ok(r.kind === 'topic' && r.id === id, q + ' -> ' + id + ' (got ' + (r.id || r.kind) + ')'); });
go('military', ['military discount', 'military discount during new years sale', 'does the new years sale stack with military']);
go('teamprice', ['do team drivers get the sale', 'do team drivers get free shipping', 'team driver discount', 'does my team account get the coupon']);
go('sponsorship', ['how do i become a team driver', 'team driver application', 'apply for team driver', 'sponsor applications']);
go('shipping', ['military free shipping', 'is shipping free']); go('sale', ['when does the sale end', 'is there a sale right now']); go('racecashrules', ['can team drivers earn race cash']);
const text = (id) => C.topicText(C.topics.find((t) => t.id === id)).join(' ');
['military', 'teamprice'].forEach((id) => ok(/group price instead of sale discounts and coupons/.test(text(id)) && /on the product pages, so no separate discount shows at checkout/.test(text(id)) && /pay shipping on every order/.test(text(id)), id + ': group price, where it shows, and shipping'));
ok(/\$100 or more ship free by ground/.test(text('shipping')) && /military and team driver accounts pay shipping/.test(text('shipping')), 'shipping: free over $100 for retail, not for group accounts');
['holiday', 'newyear'].forEach((k) => {
  C._set({ sale: { id: k, name: 'Test Sale' } });
  const o = C.runTool('store_policy', { topic: 'racecash' }, E, null, { faq });
  ok(/that account gets its group price instead of sale discounts and coupons, and pays shipping/.test(o.sale_now) && /Never say or suggest that the sale, a coupon or free shipping applies/.test(o.sale_now), k + ': the AI gets the rule with every sale detail');
});
C._set({ sale: null });
ok(!/%|percent|cost plus|over cost/i.test(text('teamprice') + C.topics.find((t) => t.id === 'military').text[1]), 'never says how the group price is worked out');
// Free shipping: the chat works out yes or no so the AI cannot get the "$100 or more" math backwards.
const fs = (q, said) => C.freeShipCheck(q, said).split(/[ .,]/)[0];
[['My order of parts will be about $150 going to Ohio, is shipping free?', 'YES'], ['is shipping free on a $150 order', 'YES'], ['150 dollars of parts shipped to Texas free?', 'YES'], ['about $1,250 of stuff shipped to New York', 'YES'],
 ['only $80 of parts to Ohio, is shipping free', 'NO'], ['$150 shipped to Hawaii free?', 'NO'], ['free shipping to Canada on $200?', 'NO'], ['I have a military account, is shipping free over $100 to Texas?', 'NO'], ['team driver account, $300 order, free shipping?', 'NO'],
 ['is shipping free on $110 to Ohio', 'Orders']].forEach(([q, a]) => ok(fs(q) === a, q + ' -> ' + a + ' (got ' + fs(q) + ')'));
ok(fs('is shipping free on a $150 order to Ohio', 'hi I have a military account') === 'NO', 'remembers the military account from earlier in the chat');
['what is race cash', 'shock oil for my b7', 'is shipping free', 'how much to ship a $50 and a $90 part'].forEach((q) => ok(C.freeShipCheck(q) === '', 'no verdict when it cannot be worked out: ' + q));
ok(/^YES/.test(C.runTool('store_policy', { topic: 'sale' }, E, null, { faq, ask: '$150 to Ohio, sale discount and free shipping?' }).is_shipping_free), 'the yes or no comes with any policy lookup');
C._set({ sale: { id: 'newyear', name: 'New Year’s Sale' } });
ok(C.saleDetail({ id: 'newyear' }, new Date('2027-01-05T18:00:00Z')).on && /never drop the word most/.test(require('fs').readFileSync(path.resolve(__dirname, '../site/frc-chat.js'), 'utf8')), 'the AI is told to keep the word most');
C._set({ sale: null });
console.log(n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
