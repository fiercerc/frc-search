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
  ok(/Retail customers only: Military and Team Driver accounts get their group price instead/.test(o.sale_now) && /never say or suggest that the sale, a coupon or free shipping applies/.test(o.sale_now), k + ': the AI gets the rule with every sale detail');
});
C._set({ sale: null });
ok(!/%|percent|cost plus|over cost/i.test(text('teamprice') + C.topics.find((t) => t.id === 'military').text[1]), 'never says how the group price is worked out');
console.log(n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
