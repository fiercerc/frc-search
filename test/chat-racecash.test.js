// Race Cash in the chat: questions reach the right answer, the facts match the Race Cash page and terms, and a typed code is hidden.
// Run: node test/chat-racecash.test.js
const path = require('path');
global.window = global;
require(path.resolve(__dirname, '../data/frc-index.js'));
const S = require('../site/frc-search.js');
const C = require('../site/frc-chat.js');
let fails = 0, n = 0;
function ok(cond, msg) { n++; if (!cond) { fails++; console.error('FAIL: ' + msg); } }
const E = new S.Engine(global.FRCS_INDEX), faq = C.parseFaq('');
const go = (id, list) => list.forEach((q) => { const r = C.route(q); ok(r.kind === 'topic' && r.id === id, q + ' -> ' + id + ' (got ' + (r.id || r.kind) + ')'); });
go('racecash', ['race cash', 'what is race cash', 'how does race cash work', 'racecash', 'do you have a rewards program', 'do you have a loyalty program', 'do i earn points', 'rewards', 'is there cash back']);
go('racecashuse', ['how do i use my race cash', 'how do i redeem race cash', 'where do i enter my race cash code', 'my race cash code isnt working', 'i lost my race cash code', 'does race cash work with the sale', 'can i use race cash during the new years sale', 'can i use race cash with a coupon']);
go('racecashbal', ['how do i check my race cash', 'what is my race cash balance', 'how much race cash do i have', 'where is my race cash', 'when can i use my race cash', 'i didn’t get my race cash']);
go('racecashend', ['does race cash expire', 'how long does race cash last', 'when does race cash expire', 'do race cash codes expire', 'what happens to race cash if i return something']);
go('racecashrules', ['do i need an account for race cash', 'does military get race cash', 'can team drivers earn race cash', 'do kits earn race cash', 'do ebay orders earn race cash', 'can i transfer race cash']);
go('military', ['military discount']); go('sale', ['new years sale', 'when does the sale end']); go('returns', ['what is your return policy']); go('coupons', ['any coupon codes?']); go('tracking', ['where is my order']); go('contact', ['are you open new years day']);
['does TKR9616 earn race cash', 'pivot points b7', 'shock mounting points eb48', 'race truck', 'race tires', 'reward'].slice(0, 5).forEach((q) => ok(C.route(q).kind === 'search', 'still a product question: ' + q));
const text = (id) => C.topicText(C.topics.find((t) => t.id === id)).join(' ');
ok(/2¢ per \$1 on parts/.test(text('racecash')) && /1¢ per \$1 on kits and electronics/.test(text('racecash')) && /30 days after your order ships/.test(text('racecash')) && /\$5/.test(text('racecash')) && /Military, Team Driver and Distributor/.test(text('racecash')), 'overview: rates, 30 days, $5 and who does not earn');
ok(/Apply Coupon/.test(text('racecashuse')) && /on top of sale prices/.test(text('racecashuse')) && /never expire/.test(text('racecashuse')), 'using a code: where, with sales, no expiry');
ok(/^\*\*Expiry/.test(text('racecashend')) && /12 months/.test(text('racecashend')) && /approved RMA/.test(text('racecashend')), 'expiry and returns come first when asked');
ok(/Clearance items, gift certificates, shipping and tax don’t earn/.test(text('racecashrules')) && /can’t be transferred/.test(text('racecashrules')), 'rules: what does not earn, no transfer');
['racecash', 'racecashbal', 'racecashuse', 'racecashrules', 'racecashend'].forEach((id) => {
  const o = C.runTool('store_policy', { topic: id, question: 'race cash' }, E, null, { faq });
  ok(!o.error && /All Race Cash rules/.test(o.wording_note) && /never ask for an email address or a code/.test(o.wording_note) && o.links.indexOf('racecash') >= 0, 'the AI gets every rule from topic ' + id);
  ok(JSON.stringify(o).length < 8000, 'fits the AI size limit: ' + id);
});
const hide = (x) => x.replace(C.RC_CODE, '[code]');
ok(hide('my code RCABCDE23456 wont work') === 'my code [code] wont work' && hide('rcabcde23456') === '[code]', 'a typed Race Cash code is hidden');
['RC10B84.1D', 'RC10B7.1', 'RC8B4.2e kit', 'RC10T84 Team Kit', 'rc buggy truck parts', 'RC12R8 pinion', 'rccontrollers'].forEach((x) => ok(hide(x) === x, 'a kit or plain words are not a code: ' + x));
ok(C.parseReply('Yes.\n[[link: racecash]]').links.join() === 'racecash', 'the AI can show the Race Cash button');
console.log(n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
