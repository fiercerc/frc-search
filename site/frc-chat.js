/*!
 * Fierce RC Chat v1.0 for fiercercsolutions.com
 * A small help assistant: answers shipping / returns / coupons / hours questions from the store's own policies,
 * and looks up parts and stock with the store's own site search (window.FRCSearch). No monthly fees, no outside services.
 * Every answer below comes from a page on the store (Terms, Shipping Policy & Rates, Returns & Warranty, Taxes, Out-of-Stock,
 * Multiple Product Orders, About Us) or from the store owner. Change a policy there, then change it here too (see CHAT.md).
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FRCChat = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var DEFAULTS = {
    phone: '708-737-7615',
    hoursText: 'Mon–Fri, 8 AM–5 PM Central (Saturday by appointment)',
    // Days the phones are closed (Central time). 'MM-DD' = every year, 'YYYY-MM-DD' = that one day only.
    // Memorial Day, Labor Day and Thanksgiving move every year: movingHoliday works them out.
    closedDays: { '01-01': 'New Year’s Day', '07-04': 'July 4th', '12-25': 'Christmas Day' },
    // What each sale gives and its last day (Central), copied from the home page. Update when a sale is set up.
    // After the last day the chat stops giving the date and the discounts by itself.
    // from / starts: the first day, when the look can go up before the sale does. follows: the sale whose discounts still run until then.
    saleDetails: {
      holiday: { until: '2026-12-31', ends: 'December 31', offer: '15% off, excluding kits and electronics, and 10% off most kits and electronics' },
      newyear: { from: '2027-01-01', starts: 'January 1', until: '2027-01-10', ends: 'January 10', follows: 'holiday', offer: '15% off, excluding kits and electronics, and 10% off most kits and electronics' }
    },
    resultsPath: '/search.html',
    queryParam: 'k',
    side: 'right',          // 'right' or 'left'
    bottom: 18,             // pixels from the bottom edge (raise it if it covers another floating badge)
    maxCards: 8,
    maxRows: 3,             // parts shown before "Show more" (no sideways sliding)
    kitPages: true,         // read a kit's own page for its parts lists, manual and setup sheets
    feedbackUrl: '',        // where thumbs up/down go. Empty = aiUrl + '/feedback'
    aiUrl: '',              // the chat brain (Cloudflare Worker address). Empty = the free rule-based chat
    manualsUrl: '',         // defaults to manuals.json next to this file
    teaser: true,           // small "Ask here" bubble once per visit
    hideOn: /checkout|onepage|payment|process_?order|paypal/i
  };
  var CFG = DEFAULTS;

  var LINKS = {
    shipping: ['Full shipping policy', '/Shipping-Policy-Rates_df_6.html'],
    returns: ['Full returns & warranty policy', '/Returns-Warranty-Policy_df_10.html'],
    coupons: ['See this month’s coupons', '/fierce-rc-solutions-coupon-codes.html'],
    clearance: ['Clearance items', '/clearance-items.html'],
    military: ['Military Discount page', '/military-discount.html'],
    gift: ['Gift certificates', '/gift-certificates.html'],
    contact: ['Send us a message', '/contact-us.html'],
    account: ['My Account', '/myaccount.asp'],
    international: ['International shipping rates', '/international-shipping.html'],
    help: ['Help & FAQ', '/help-and-faq.html'],
    about: ['About us', '/about-us.html'],
    sponsorship: ['Team Sponsorship page', '/team-sponsorship.html'],
    racecash: ['Race Cash page', '/race-cash-rewards.html'],
    racecashterms: ['Race Cash terms', '/Race-Cash-Rewards_df_36.html']
  };

  // Military and Team Driver accounts (Pete, Jan 1 2027): group price only. No sale discounts, no coupons, no free shipping. Never say how the group price is worked out.
  var GROUP_PRICE = 'Military and team driver accounts get their group price instead of sale discounts and coupons. Sign in and you’ll see it on the product pages, so no separate discount shows at checkout. They also pay shipping on every order, because free shipping is for retail orders.';
  var GROUP_NOTE = ' One exception, only when the customer has or asks about a Military or Team Driver account: that account gets its group price instead of sale discounts and coupons, and pays shipping on every order. Never say or suggest that the sale, a coupon or free shipping applies to it, and do not suggest ordering from a separate retail account.';
  // "Is shipping free on my $150 order to Ohio?" The AI got the "$100 or more" math backwards about half the time, so the chat works it out and hands over the yes or no.
  var LOWER48 = /\b(alabama|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new (hampshire|jersey|mexico|york)|(north|south) (carolina|dakota)|ohio|oklahoma|oregon|pennsylvania|rhode island|tennessee|texas|utah|vermont|virginia|washington|wisconsin|wyoming)\b/i;
  var NOT_LOWER48 = /\b(alaska|hawaii|guam|virgin islands|canada|canadian|international|overseas|outside the (us|usa|states))\b/i;
  function freeShipCheck(ask, said) {
    var q = String(ask || ''), end = ' Start with this same yes or no and never contradict it.';
    if (!/\b(ship|shipping|shipped|postage)\b/i.test(q)) return '';
    if (/\b(military|veterans?|team (drivers?|accounts?))\b/i.test(q + ' ' + String(said || ''))) return 'NO. Military and team driver accounts pay shipping on every order, even over $100.' + end;
    if (NOT_LOWER48.test(q)) return 'NO. Free shipping is only for the lower 48 US states.' + end;
    var m = q.match(/\$\s?\d[\d,]*(\.\d+)?|\b\d[\d,]*(\.\d+)? (dollars|bucks)\b/gi) || [];
    if (m.length !== 1) return '';
    var n = parseFloat(m[0].replace(/[^\d.]/g, '')), amt = '$' + n;
    if (n < 100) return 'NO. ' + amt + ' is under $100. Orders of $100 or more ship free by ground to the lower 48 US states.' + end;
    if (n < 120) return 'Orders of $100 or more ship free by ground to the lower 48 US states. ' + amt + ' is close to that line, so say the cart shows the free ground option when the order qualifies. Do not promise it.';
    return (LOWER48.test(q) ? 'YES. ' + amt + ' is $100 or more, so it ships free by ground.' : 'YES, if it ships to one of the lower 48 US states: ' + amt + ' is $100 or more, so it ships free by ground. Not to Alaska, Hawaii or outside the US.') + ' They choose the free ground option at checkout.' + end;
  }
  // Race Cash (our rewards program): every rule on /race-cash-rewards.html and its terms page. Update both when the rules change.
  var RC_NOTE = 'All Race Cash rules (answer only from these): free, nothing to join. Every retail order on fiercercsolutions.com earns, with or without an account, tied to the email address on the order; different email addresses are kept separate. Parts and accessories earn 2 cents per $1, kits and electronics earn 1 cent per $1, figured on what is paid for the items after sale prices and coupons. Shipping, tax, gift certificates and clearance items do not earn. Military, Team Driver and Distributor accounts get special pricing and do not earn. eBay and other marketplace orders do not earn. Race Cash is ready 30 days after the order ships (our return window). Every $5 of ready Race Cash becomes a code we email automatically; the customer types it in the Apply Coupon box at checkout. Codes work on top of sale prices and monthly coupons, on merchandise only; what is left on a code stays for the next order; a lost code can be found again on the customer\'s Race Cash page. Emailed codes never expire; Race Cash that is not a code yet expires after 12 months without an order, and any order starts the 12 months over. A cancelled or returned order loses the Race Cash it earned; if it was already sent as a code we may take it out of later Race Cash. Race Cash used on items returned with an approved RMA goes back on the account. No cash value; it cannot be sold, transferred or paid out. Each product page shows what that item earns under its price, and the shipping email shows what the order earned and the day it is ready. Balance: the customer enters their email in the My Race Cash form on the Race Cash page and we email them a private link. You cannot see a balance or a code: never ask for an email address or a code in the chat, and never promise an amount; if you work out an example, say about and that the product page has the exact amount. A Race Cash code is not a monthly coupon code, so it is fine to talk about it during a sale.';
  // A Race Cash code is worth money, so one typed in the chat is hidden before it is shown, saved or sent anywhere. Same letters and numbers as the hub makes (no 0, 1, I, O), so kit names like RC10B84.1D never match.
  var RC_CODE = /\bRC[A-HJ-NP-Z2-9]{10}\b/gi;

  var MANUAL_LINE = 'Please use the instruction manual for the kit(s) listed to verify compatibility and no additional items are necessary before purchasing.';

  /* =====================================================================
   * 1. WHAT THE BOT KNOWS
   * keys: [regex, weight]. The text is lowercased with punctuation turned into spaces first.
   * soft: look for products first (the question is usually about a specific part); show the topic if nothing is found.
   * ===================================================================== */
  var TOPICS = [
    {
      id: 'shipping', chip: 'Shipping cost',
      keys: [[/\bfree shipping\b/, 4], [/\bshipping (cost|costs|rate|rates|charge|charges|fee|fees|price)\b/, 4], [/\bhow much (is|does|for|to)\b.*\b(ship|shipping|postage)\b/, 4], [/\bship(ping|s)?\b/, 2], [/\bpostage\b/, 3], [/\b(ups|fedex|usps)\b/, 2], [/\bcarrier\b/, 2], [/\bflat rate\b/, 3]],
      text: [
        'Orders of **$100 or more ship free by ground** to the lower 48 US states. Choose the free ground shipping option at checkout. Free shipping is for retail orders: military and team driver accounts pay shipping.',
        'Shipping is calculated in your cart from your address and live carrier rates (USPS, UPS and FedEx), so you see the cost before you pay. Orders to Alaska, Hawaii and international addresses are charged for shipping.',
        'Canada has a lower-cost option delivered by Canada Post, with a bigger discount on orders of $100 or more.'
      ],
      note: 'If asked where orders ship from: most orders ship from our warehouse in Orland Park, Illinois (call it a warehouse, never a shop); some items ship directly from our distributor partners the same day with tracking, seamless for the customer (topic dropship has the wording). Every order comes with a packing list, not an invoice.',
      links: ['shipping', 'international'], follow: ['delivery', 'international', 'coupons']
    },
    {
      id: 'delivery', chip: 'How fast will it ship?',
      keys: [[/\bhow (long|fast|soon|quick|quickly)\b/, 1], [/\bdelivery\b/, 3], [/\b(delivery|shipping|ship) (time|times|take|takes|speed)\b/, 4], [/\bwhen (will|would|does|do) (it|my|the|i)\b.*\b(ship|shipped|arrive|get here|be here|deliver)/, 4], [/\b(arrive|arrives|arrival|get here)\b/, 2], [/\b(cutoff|cut off|same day|next day|overnight|express|rush)\b/, 3], [/\b(saturday|sunday|weekend|holiday)\b.*\bship/, 3], [/\bdo you ship (on|same)\b/, 3]],
      text: [
        'Orders are processed the **same day, Monday to Saturday**. The shipping cutoff is **1:00 PM Central**. We do not ship on Sundays or US holidays.',
        'Typical ground delivery is **2 to 4 days** within the continental US.',
        'Your order ships once the complete order is ready, and tracking is emailed when it ships.'
      ],
      links: ['shipping'], follow: ['tracking', 'shipping', 'stock']
    },
    {
      id: 'tracking', chip: 'Track my order',
      keys: [[/\btracking\b/, 4], [/\btrack (my|an|the|a|it)\b/, 4], [/\bwhere('?s| is) my (order|package|parcel|stuff|parts|shipment)\b/, 5], [/\border status\b/, 4], [/\b(has|did|is|was) (my|the) (order|package) (ship|shipped|sent|on its way)/, 4], [/\b(haven'?t|have not|never|didn'?t|did not) (got|get|gotten|received|receive)\b/, 4], [/\bnot (received|here|arrived)\b/, 3], [/\bshipping (confirmation|notification)\b/, 3], [/\bstatus of my\b/, 4]],
      text: [
        'When your order ships, tracking is **emailed to you** from orders@fiercercsolutions.com (check your spam folder if you do not see it). You can also see it in your order history on your account page.',
        'If your order ships in more than one box, **every box gets its own tracking email** showing what is inside. The first email also lists what is still to ship.',
        'If something looks wrong, call us at {phone} with your order number and we’ll look into it.'
      ],
      links: ['order', 'account', 'help'], call: true, follow: ['delivery', 'cancel']
    },
    {
      id: 'returns', chip: 'Returns',
      keys: [[/\breturns?\b/, 3], [/\brefund(s|ed)?\b/, 4], [/\bexchange\b/, 3], [/\bsend (it |this |them )?back\b/, 4], [/\brestocking\b/, 4], [/\bmoney back\b/, 4], [/\bstore credit\b/, 3], [/\brma\b/, 2]],
      text: [
        'We accept **new, unused items in their original, unopened packaging within 30 days** of the confirmed delivery date. Returns are for store credit or a partial refund to the original payment method.',
        'A refund to the original payment method could have a restocking fee of up to 15%. There is typically no fee when the item comes back 100% new, unopened and undamaged. Original shipping charges are not refunded, and return shipping is paid by the customer unless we shipped the wrong item.',
        'To start a return: log in, go to **My Account**, open the order with View Details and click **Add New RMA**. Please wait for our reply with instructions before you ship anything back. Ordered without an account? Contact us and we will set up the return for you.'
      ],
      links: ['returns', 'account'], call: true, follow: ['warranty', 'cancel']
    },
    {
      id: 'warranty', chip: 'Warranty / defective',
      keys: [[/\bwarrant(y|ies)\b/, 4], [/\bdefect(ive)?\b/, 4], [/\b(broken|broke|faulty)\b/, 1], [/\b(dead on arrival|doa)\b/, 4], [/\b(not working|doesn'?t work|does not work|stopped working|won'?t work)\b/, 2], [/\bwrong (item|part|one|size)\b/, 4], [/\b(arrived|came|showed up) (damaged|broken|cracked)\b/, 4], [/\bdamaged\b/, 1], [/\bmissing (part|parts|item|items|piece)\b/, 3]],
      text: [
        'Most manufacturers handle warranty directly with the customer, and contacting them first is usually fastest. Please keep us informed, and tell us if you have any trouble with the process.',
        'If an item arrived damaged or we sent the wrong one, contact us right away. Brand details are in our Returns and Warranty Policy.'
      ],
      links: ['returns'], call: true, follow: ['returns']
    },
    {
      id: 'coupons', chip: 'Coupons & deals',
      keys: [[/\bcoupons?\b/, 4], [/\b\d{2,3}save\d{1,3}\b/, 6], [/\bpromo(tion|tions)?( code)?\b/, 4], [/\b(discount|promo|coupon) codes?\b/, 4], [/\bdiscounts?\b/, 2], [/\b(on sale|deals?|specials|markdowns?|save money)\b/, 2], [/\bclearance (items?|section|sale|bin)\b/, 3], [/\bcheaper\b/, 1]],
      text: [
        'All current codes are on our **Discount Coupons** page, and new codes are posted every month.',
        'Add your items to the cart, then enter your code at checkout. The more you spend, the more you save, so pick the code that matches your order total.',
        'Marked-down items are in the Clearance section.'
      ],
      links: ['coupons', 'clearance'], follow: ['shipping', 'military']
    },
    {
      id: 'sale', chip: 'Sale dates',
      keys: [[/\bsales?\b.*\b(end|ends|ended|ending|over|last|lasts|run|runs|running|until|till|through|thru|expires?|still|going on|start|starts|started|begin|begins|date|dates|details)\b/, 6], [/\b(end|ends|ended|ending|how long|still|last day|expires?|start|starts|begin|begins)\b.*\bsales?\b/, 6], [/\b(holiday|christmas|xmas|new year'?s?( day'?s?| eve'?s?)?|black friday|cyber monday|current) (sales?|deals?)\b/, 5], [/\b(is there|are there|any|having) (a |any )?(store ?wide |site ?wide |current )?sales?\b/, 4], [/\bwhat('?s| is|s)? (is )?on sale\b/, 4], [/^(?!.*\b(open|closed|hours)\b).*(\bnew year'?s?\b.*\b(sales?|deals?)\b|\b(sales?|deals?)\b.*\bnew year)/, 5], [/^ ((and|so|ok|okay) )*when (does|will|is) (it|this|that) (going to )?(ends?|over) $/, 4], [/\b(sold out|out of stock|restock|rain ?check|sale price|returns?|refunds?|exchange|charged|ordered|my order)\b/, -5], [/\b(military|veterans?|gift (cards?|certificates?)|canada|engine)\b/, -30]],
      text: [
        'There is no store-wide sale running right now.',
        'Marked-down items are in the Clearance section, and this month’s codes are on our **Discount Coupons** page.'
      ],
      links: ['clearance', 'coupons'], follow: ['coupons', 'shipping']
    },
    {
      id: 'racecashbal', chip: 'My Race Cash balance',
      keys: [[/\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b.*\b(balance|check|see|track|ready|available|hold|pending|how long|when|haven't|havent|didn't|didnt|never got|missing|where('?s| is| are)? (is |are )?my|how much (do i|have i)|do i have)\b|\b(balance|check|see|track|ready|available|hold|pending|how long|when|haven't|havent|didn't|didnt|never got|missing|where('?s| is| are)? (is |are )?my|how much (do i|have i)|do i have)\b.*\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b/, 50]],
      text: [
        'Go to our **Race Cash page** and enter your email in the **My Race Cash** form. We’ll email you a private link that shows what you’ve earned, what’s on hold and your codes.',
        'Race Cash is ready **30 days after your order ships**. Your shipping email shows what the order earned and the day it’s ready. At **$5** we email you a code automatically.'
      ],
      note: RC_NOTE, links: ['racecash'], follow: ['racecashuse', 'racecashrules', 'racecashend']
    },
    {
      id: 'racecashuse', chip: 'Using a Race Cash code',
      keys: [[/\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b.*\b(use|using|used|redeem|spend|code|codes|coupons?|checkout|apply|enter|stack|combine|sales?|lost|works? (with|on|during|at|for))\b|\b(use|using|used|redeem|spend|code|codes|coupons?|checkout|apply|enter|stack|combine|sales?|lost|works? (with|on|during|at|for))\b.*\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b/, 50]],
      text: [
        'Type your Race Cash code in the **Apply Coupon** box at checkout. It works on top of sale prices and with our monthly coupons.',
        'If your order costs less than the code, the rest stays on it for next time. Lost your code? You can find it again on your Race Cash page. Codes we’ve emailed never expire.',
        'If a code isn’t working, call us or send us a message, and please don’t type the code in this chat.'
      ],
      note: RC_NOTE, links: ['racecash', 'contact'], call: true, follow: ['racecashbal', 'racecashrules', 'racecashend']
    },
    {
      id: 'racecashend', chip: 'Expiry & returns',
      keys: [[/\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b.*\b(expires?|expired|expiration|run out|last|good for|returns?|returned|refund|cancel|cancell?ed)\b|\b(expires?|expired|expiration|run out|last|good for|returns?|returned|refund|cancel|cancell?ed)\b.*\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b/, 55]],
      text: [
        '**Expiry:** codes we’ve emailed never expire. Race Cash that isn’t a code yet expires after 12 months without an order, and any order starts the 12 months over.',
        '**Returns:** a cancelled or returned order loses the Race Cash it earned. Race Cash you used on items returned with an approved RMA goes back on your account.'
      ],
      note: RC_NOTE, links: ['racecash', 'racecashterms'], follow: ['racecashbal', 'racecashuse', 'racecashrules']
    },
    {
      id: 'racecashrules', chip: 'Who earns & how much',
      keys: [[/\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b.*\b(military|veterans?|team drivers?|distributors?|ebay|clearance|gift|transfer|cash out|account|sign ?up|join|guest|terms|rules|kits?|electronics|shipping|tax)\b|\b(military|veterans?|team drivers?|distributors?|ebay|clearance|gift|transfer|cash out|account|sign ?up|join|guest|terms|rules|kits?|electronics|shipping|tax)\b.*\b(race ?cash|rewards?( points?| program)?|loyalty( points?| program)?)\b/, 50]],
      text: [
        '**Who earns:** retail orders on our site, with or without an account. It’s tied to the email on your order. Military, Team Driver and Distributor accounts get special pricing and don’t earn. eBay orders don’t earn either.',
        '**How much:** 2¢ per $1 on parts and accessories, and 1¢ per $1 on kits and electronics, after discounts. Clearance items, gift certificates, shipping and tax don’t earn.',
        'Race Cash has no cash value and can’t be transferred.'
      ],
      note: RC_NOTE, links: ['racecash', 'racecashterms'], follow: ['racecashbal', 'racecashuse', 'racecashend']
    },
    {
      id: 'racecash', chip: 'Race Cash rewards',
      keys: [[/\brace ?cash\b/, 45], [/\brewards?( points?| program| system)?\b/, 5], [/\bloyalty\b/, 5], [/\b(earn|earning|get|have|offer|collect|redeem|use|my) (any |store |customer )?points\b/, 5], [/\bpoints? (program|system)\b/, 5], [/\bcash ?back\b/, 5]],
      text: [
        '**Race Cash** is our free rewards program. You earn **2¢ per $1 on parts** and **1¢ per $1 on kits and electronics**, based on what you pay after discounts. There’s nothing to join, and you don’t need an account.',
        'It’s ready 30 days after your order ships. Each time you reach **$5**, we email you a code to use at checkout, and it works on top of sale prices.',
        'Military, Team Driver and Distributor accounts get special pricing and don’t earn Race Cash.'
      ],
      note: RC_NOTE, links: ['racecash'], follow: ['racecashbal', 'racecashuse', 'racecashrules']
    },
    {
      id: 'military', chip: 'Military discount',
      keys: [[/\bmilitary\b/, 5], [/\bveterans?\b/, 4], [/\bactive duty\b/, 4], [/\bdd ?214\b/, 5], [/\.mil\b/, 4], [/\bservice ?members?\b/, 4], [/\barmed forces\b/, 4], [/\b(army|navy|marines?|air force|coast guard)\b/, 3]],
      text: [
        'Yes, we offer a **military discount** for active and retired servicemen and women. Create an account with your .mil email address, then email us your username for verification. Retirees also send a copy of their DD214. Once approved, your discount applies when you order.',
        GROUP_PRICE
      ],
      links: ['military'], call: true, follow: ['coupons']
    },
    {
      id: 'teamprice', chip: 'Team driver pricing',
      keys: [[/^(?!.*\b(become|apply|application|join|sponsor\w*|resume|sign up)\b)(.*\bteam (drivers?|accounts?)\b.*\b(discounts?|sales?|coupons?|codes?|price|prices|pricing|shipping|ship)\b|.*\b(discounts?|sales?|coupons?|codes?|price|prices|pricing|shipping|ship)\b.*\bteam (drivers?|accounts?)\b)/, 32]],
      text: [
        GROUP_PRICE,
        'If you’re signed in and don’t see your team price, call us or send us a message.'
      ],
      links: ['account', 'contact'], call: true, follow: ['sponsorship']
    },
    {
      id: 'sponsorship', chip: 'Team sponsorship',
      keys: [[/\bsponsor(s|ed|ing|ship|ships)?\b/, 5], [/\bteam drivers?\b/, 5], [/\b(race|racing|driver) team\b/, 4], [/\bjoin\b.*\bteam\b/, 4], [/\bracing resume\b/, 5], [/\bresume\b/, 2], [/\b(setups?|sheets?)\b/, -6]],
      // window: the dates on our Team Sponsorship page. Update both each year when the page changes.
      window: { opens: '2026-12-01', until: '2026-12-22', label: 'Tuesday, December 22, 2026' },
      text: [
        'We pick our **team drivers once a year**. Fierce RC Solutions backs racers who represent FRC at their home tracks and at big events.',
        '{window}',
        '**How to apply:** email your racing resume (PDF preferred) to **info@fiercercsolutions.com** with the subject “Team Driver Application – Your Name”. Include your name, city and state, home tracks, the classes you race, your current equipment (kits, electronics, motor, tires, radio), race results from the last season or two (biggest events first), any current sponsors, your social media links and a recent photo of you at the track.',
        '**Current team drivers:** spots don’t renew on their own. Send an updated resume each year to stay on the team.',
        'We look for good sportsmanship, a positive attitude at the track and online, and helping newer racers. Results matter, but how you represent FRC matters more. We review every resume after the deadline and email every applicant with our decision.'
      ],
      note: 'Answer only from this text. Benefits, discounts, product support and age limits are not published: never list or guess any; say those details come from us after a driver is picked, or to email info@fiercercsolutions.com. Never promise a spot. Resumes sent outside the application window are not reviewed. Add [[link: sponsorship]] so they can open the page.',
      links: ['sponsorship'], follow: ['contact']
    },
    {
      id: 'special', chip: 'Can’t find a part?',
      keys: [[/\bspecial orders?\b/, 5], [/\b(can'?t|cannot|can not|couldn'?t|could not|unable to) (find|see|locate)\b/, 4], [/\b(don'?t|do not|didn'?t) (see|find)\b/, 3], [/\bnot (listed|on (the |your )?(site|website))\b/, 4], [/\b(isn'?t|is not) (listed|on (the |your )?(site|website))\b/, 4], [/\bcan you (order|get|source)\b/, 4], [/\bdiscontinued\b/, 2]],
      text: [
        'Try the part number or the brand name (the search forgives typos). If you still can’t find it, send us the brand and part number. We take **special orders** for parts and sizes we don’t list.'
      ],
      links: ['contact'], call: true, follow: ['stock']
    },
    {
      id: 'stock', chip: 'Out of stock / backorder', soft: true,
      keys: [[/\bback ?in stock\b/, 5], [/\brestock(ed|ing)?\b/, 5], [/\bback ?orders?(ed)?\b/, 5], [/\bout of stock\b/, 4], [/\bwaiting list\b/, 4], [/\beta\b/, 3], [/\bwhen (will|are|do|is|does).*\b(back|available|restock|get more|have more|coming|in stock|arrive)\b/, 4], [/\bcoming (soon|back)\b/, 3], [/\bno longer (available|in stock)\b/, 3]],
      text: [
        'On the product page, click **Put me on the Waiting List** and enter your email. We will email you when it is available.',
        'If you order something that is not in stock, we order it from our distributors the same business day. It usually arrives at our warehouse within 2 to 3 business days. Your order ships once the complete order is ready, and we keep you informed.',
        'To check a specific part, type its name or part number and I’ll show its stock.'
      ],
      links: [], call: true, follow: ['mixed', 'special']
    },
    {
      id: 'mixed', chip: 'Order with a backordered item',
      keys: [[/\bship (it |them |everything )?(together|all at once|in one)\b/, 4], [/\bsplit (my |the )?(order|shipment)\b/, 4], [/\bpartial (shipment|order)\b/, 4], [/\bin ?stock items? first\b/, 4], [/\bhold (my|the) order\b/, 4], [/\bship what('?s| is) in stock\b/, 4], [/\bmultiple (shipments|packages|boxes)\b/, 3], [/\bmore than one (box|package|shipment)\b/, 3]],
      text: [
        'Your order ships once the **complete order is ready**.',
        'If an order does ship in more than one box, every box gets its own tracking email that shows what is inside, and the first email lists what is still to ship.'
      ],
      links: ['help', 'contact'], call: true, follow: ['stock']
    },
    {
      id: 'international', chip: 'Canada & international',
      keys: [[/\bcanad(a|ian)\b/, 5], [/\binternational(ly)?\b/, 5], [/\b(overseas|worldwide|abroad|outside (of )?(the )?(us|usa|states|country))\b/, 5], [/\b(europe|australia|uk|england|germany|japan|mexico|brazil|new zealand|china)\b/, 4], [/\b(alaska|hawaii|puerto rico|guam|virgin islands)\b/, 5], [/\b(apo|fpo|dpo)\b/, 5], [/\bship(ping)? to (my )?(country|canada)\b/, 4], [/\bcustoms|duties|import (fee|fees|tax)\b/, 4]],
      text: [
        'Yes. We ship to Canada and most countries. Canada has a lower-cost option delivered by Canada Post, with a bigger discount on orders of $100 or more.',
        'Orders to Alaska, Hawaii and international addresses are charged for shipping. Your rate shows in your cart once your address is entered.'
      ],
      links: ['international', 'shipping'], follow: ['shipping', 'tax']
    },
    {
      id: 'tax', chip: 'Sales tax',
      keys: [[/\bsales tax\b/, 5], [/\btaxes\b/, 4], [/\btax\b/, 3], [/\btax ?exempt\b/, 5], [/\bresale\b/, 3]],
      text: [
        'We automatically charge sales tax on orders delivered to the state where we’re located (Illinois). For orders shipped anywhere else, you’re responsible for any sales or other taxes that apply.',
        'Tax-exempt question? Please call or message us.'
      ],
      links: ['contact'], call: true, follow: ['shipping']
    },
    {
      id: 'payment', chip: 'Payment options',
      keys: [[/\bpayments?\b/, 3], [/\bpay (later|with|by|using)\b/, 4], [/\bhow (do|can|should) i pay\b/, 5], [/\b(paypal|venmo|affirm|amazon pay|klarna|zelle|cash app)\b/, 4], [/\b(credit|debit) cards?\b/, 4], [/\bfinanc(e|ing)\b/, 3], [/\b(layaway|installments?|payment plan)\b/, 4], [/\bsurcharge\b/, 3], [/\bcard (declined|didn'?t work|was declined)\b/, 4], [/\b(check|money order|cash)\b.*\bpay|\bpay.*\b(check|money order|cash)\b/, 3]],
      text: [
        'We accept Visa, Mastercard, Discover and American Express, plus PayPal, Amazon Pay, Apple Pay and Affirm. There is **no surcharge** for paying by credit card. Please enter the billing address and phone number your card company has on file, so your order is not delayed.',
        'Choose Affirm at checkout to pay over time.*',
        '*Payment options through Affirm are subject to an eligibility check and are provided by these lending partners: affirm.com/lenders. Options depend on your purchase amount, and a down payment may be required. CA residents: Loans by Affirm Loan Services, LLC are made or arranged pursuant to a California Financing Law license. For licenses and disclosures, see affirm.com/licenses.'
      ],
      links: ['gift'], call: true, follow: ['shipping', 'coupons']
    },
    {
      id: 'contact', chip: 'Hours & contact',
      keys: [[/\bphone( number)?\b/, 4], [/\b(call|text) (you|us|the store)\b/, 3], [/\btalk to\b/, 4], [/\bspeak (to|with)\b/, 4], [/\b(real |live )?(person|human|someone|somebody|rep|representative|agent|employee|owner|manager)\b/, 3], [/\bcustomer (service|support)\b/, 4], [/\bhours\b/, 4], [/\bwhat time\b.*\b(open|close)/, 4], [/\b(are you|you) open\b/, 4], [/\b(open|closed)\b.*\b(christmas|new years?|thanksgiving|memorial day|labor day|july 4|4th of july|holidays?)\b/, 4], [/\bwhen (are|do) you (open|close)\b/, 4], [/\b(your|store|shop|physical|mailing|business) address\b/, 4], [/\bwhat('?s| is) (the |your )?address\b/, 4], [/\b(location|located)\b/, 3], [/\bwhere are you\b/, 4], [/\b(pick ?up|pickup|will call|walk ?in|storefront|in person)\b/, 4], [/\be-?mail (you|us|address)\b/, 3], [/\bcontact\b/, 3], [/\bhelp\b/, 1]],
      text: [
        '**Phone: {phone}**. {hours}. Closed New Year’s Day, Memorial Day, July 4th, Labor Day, Thanksgiving and Christmas Day.',
        '{open}',
        'We’re an online store in Orland Park, Illinois (southwest suburbs of Chicago): 16308 107th Ave, Unit 6. Local pickup is available when it’s arranged ahead of time.'
      ],
      links: ['contact'], call: true, follow: ['tracking', 'returns']
    },
    {
      id: 'cancel', chip: 'Cancel or change an order',
      keys: [[/\bcancel(l?ed|l?ing)?\b/, 4], [/\bchange (my|the) (order|address|shipping)\b/, 5], [/\bwrong (shipping )?address\b/, 5], [/\b(update|fix|edit|modify) (my|the) (order|address)\b/, 4], [/\badd (an? |another )?(item|part|something)s? to (my|the|an) order\b/, 5], [/\bcombine (my )?orders?\b/, 4], [/\bforgot to add\b/, 4]],
      text: [
        'You may cancel your order at any time before it ships. For a cancellation or a change (address, adding an item), **call us as soon as you can** at {phone}, or use the Contact Us page.'
      ],
      links: ['contact'], call: true, follow: ['tracking', 'returns']
    },
    {
      id: 'giftcert', chip: 'Gift certificates',
      keys: [[/\bgift (certificates?|cards?)\b/, 5], [/\bgift\b/, 2]],
      text: ['Gift certificates come in several amounts and can be used toward anything in the store.'],
      links: ['gift'], follow: ['payment']
    },
    {
      id: 'brands', chip: 'Brands we carry',
      keys: [[/\b(what|which) brands?\b/, 5], [/\bbrands? (do|can) you\b/, 5], [/\bwhat (do|can) you (sell|carry|offer|stock)\b/, 4], [/\bwhat kind of (stuff|products|parts)\b/, 3]],
      text: [
        'We specialize in **1/8 and 1/10 scale RC racing kits, parts and upgrades** from **Tekno RC, Team Associated, HB Racing and Mugen Seiki**, plus brands like JConcepts, Hobbywing, Futaba, Exotek, Avid, Pro-Line, Savox and Tekin.',
        'Type a brand or part name and I’ll show what we have.'
      ],
      links: [], follow: ['special']
    },
    {
      id: 'account', chip: 'My account',
      keys: [[/\b(log ?in|sign ?in|password|username|register|create (an )?account|my account)\b/, 4], [/\border history\b/, 4], [/\baccount\b/, 2]],
      text: [
        'You do not need an account to order; you can check out as a guest. With an account you can see your order history, track orders and start a return online.',
        'If you can’t sign in, use the forgot-password option on the login page, or call {phone}.'
      ],
      links: ['account'], call: true, follow: ['tracking']
    },
    {
      id: 'preorder', chip: 'Pre-orders',
      keys: [[/\bpre ?-?orders?(ed|ing)?\b/, 5], [/\bnew releases?\b/, 4], [/\bcoming soon\b/, 2]],
      text: [
        'Pre-orders and new releases are always listed on our website, and we post them on our Facebook and Instagram pages.',
        'We only mark a pre-order item in stock for the quantity we have coming. If you can add it to your cart, yours is reserved. There is always a stated ETA on the item page.',
        'When the page shows Waiting List, that pre-order is sold out. When another batch becomes available, the pre-order starts again. An order with a pre-order item ships once the complete order is ready.'
      ],
      links: ['help'], follow: ['stock', 'delivery']
    },
    {
      id: 'pricematch', chip: 'Price match',
      keys: [[/\bprice ?match(ing|es)?\b/, 6], [/\bmatch (a |the |that |their )?price\b/, 6], [/\bbeat (a |the |that |their )?price\b/, 5], [/\bcheaper (at|on|from|elsewhere)\b/, 4]],
      text: [
        'We will consider matching a price from a mainstream store, and if we can, we will. We need proof of the price, and it has to be a public price we can see for ourselves.',
        'Price matches are decided case by case. Contact us before you place your order.'
      ],
      links: ['contact'], call: true, follow: ['coupons']
    },
    {
      id: 'dropship', chip: 'Where orders ship from',
      keys: [[/\bdrop ?-?ship(s|ped|ping)?\b/, 6], [/\bship(s|ped)? (directly )?from (the |a |your )?(distributor|manufacturer|warehouse|somewhere else)\b/, 5], [/\bwhere (do|does|are|is|will|would) .*\bship(ped|ping)? from\b/, 6], [/\bship(s|ped)? (out )?from where\b/, 6]],
      text: [
        'Most orders ship from our **warehouse in Orland Park, Illinois**.',
        'Some items ship directly from our distributor partners, and it’s seamless for you: they go out the same day with tracking, and you can see the order and tracking in your account like any other order.'
      ],
      note: 'Where orders ship from: call it our warehouse in Orland Park, Illinois, never a shop. Drop-shipped items are seamless for the customer, so do not suggest calling to find out where an order ships from. Every order comes with a packing list, not an invoice (topic invoice).',
      links: ['account'], follow: ['tracking']
    },
    {
      id: 'invoice', chip: 'Invoice or packing list',
      keys: [[/\b(paper |printed )?invoices?\b/, 5], [/\bpacking (slip|list)s?\b/, 5], [/\breceipt (in|with) (the )?(box|package|order)\b/, 5]],
      text: [
        'Every order comes with a **packing list**, not an invoice.',
        'You can view and print your order anytime in your account.'
      ],
      note: 'Invoices: no order comes with an invoice, only a packing list. The customer can view and print the order in their account. Do not suggest calling about this.',
      links: ['account'], follow: ['tracking']
    },
    {
      id: 'saleprice', chip: 'Sold out during a sale',
      keys: [[/\bsold out\b.*\bsale\b|\bsale\b.*\bsold out\b/, 6], [/\bsale price\b.*\b(out of stock|sold out|restock|back in)\b/, 6], [/\b(out of stock|restock|back in)\b.*\bsale price\b/, 6], [/\brain ?check\b/, 6]],
      text: [
        'Contact us while the sale is running. If we can get the item back in stock quickly, we will make sure you get the sale price.',
        'Items with a long wait or no firm restock date are not included. We decide this item by item and will tell you right away which it is.'
      ],
      links: ['contact'], call: true, follow: ['stock']
    },
    {
      id: 'setup', chip: 'Setup & tuning', soft: true,
      keys: [[/\bset ?-?ups?( sheets?)?\b/, 4], [/\btun(e|ing)\b/, 3], [/\bbaseline\b/, 4], [/\b(ride height|camber|toe|droop|caster|roll cent(er|re)|anti[- ]squat|gearing)\b/, 3], [/\bwhat (oil|weight|wt|spring|piston|tire|tires|pinion|gear)\b/, 3]],
      text: [
        'Open your kit’s page and look for the **Setup Sheets** and **Instruction Manual** tabs. The factory baseline sheet is the best starting point, and they are on many of our Tekno RC, Team Associated, HB Racing and Mugen Seiki kit pages.',
        'Tell me your car and what you are tuning (for example “shock oil for my B7 on carpet”) and I’ll show the parts we carry for it.',
        'For setup advice from a person, call {phone} or send us a message.'
      ],
      links: ['contact'], call: true, follow: ['fitment']
    },
    {
      id: 'fitment', chip: 'Will it fit?', soft: true,
      keys: [[/\bwill (it|this|that|the|these) .*\bfit\b/, 4], [/\bdoes (it|this|that|the) .*\bfit\b/, 4], [/\bdo (these|they|those) fit\b/, 4], [/\b(fit|fits|fitment)\b/, 3], [/\bcompatib(le|ility)\b/, 4], [/\b(work|works) (with|on)\b/, 2], [/\binterchang(e|eable)\b/, 4], [/\bwhat (do|will|would) i need\b/, 3]],
      text: [
        'Tell me your car and the part (for example “EB48 2.2 shock tower”) and I’ll show what we have. Many kit pages also have Replacement Parts and Option Parts tabs, plus the Instruction Manual and Setup Sheets.',
        MANUAL_LINE,
        'Not sure? Call or message us and we’ll help you sort it out.'
      ],
      links: ['contact'], call: true, follow: ['special']
    }
  ];
  var BY_ID = {};
  TOPICS.forEach(function (t) { BY_ID[t.id] = t; });

  /* =====================================================================
   * 2. PURE HELPERS (tested in Node)
   * ===================================================================== */

  function norm(s) {
    return ' ' + String(s == null ? '' : s).toLowerCase().replace(/[‘’`]/g, "'").replace(/[^a-z0-9.\/'\-\s$]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  // **bold** and {phone}; everything else is escaped text.
  function fmt(s, vars) {
    vars = vars || {};
    return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\{(phone|hours|open)\}/g, function (m, k) {
      if (k === 'phone') return '<a href="tel:' + esc(String(CFG.phone).replace(/\D/g, '')) + '">' + esc(CFG.phone) + '</a>';
      return vars[k] != null ? esc(vars[k]) : (k === 'hours' ? esc(CFG.hoursText) : '');
    });
  }
  function money(n) {
    n = Number(n) || 0;
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  var PN = /\b[a-z]{2,6}[- ]?\d{3,}[a-z0-9.\-]*/i;

  // Day and minutes in Chicago, so "phones are open" is right wherever the shopper is.
  function chicago(date) {
    try {
      var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date || new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return { day: o.weekday, mins: (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10), y: +o.year, m: +o.month, d: +o.day };
    } catch (e) { return null; }
  }
  function movingHoliday(m, d, wd) {
    if (m === 5 && wd === 'Mon' && d >= 25) return 'Memorial Day';
    if (m === 9 && wd === 'Mon' && d <= 7) return 'Labor Day';
    if (m === 11 && wd === 'Thu' && d >= 22 && d <= 28) return 'Thanksgiving';
    return '';
  }
  // The Chicago calendar day n days after c: its weekday, a short label, and the holiday name when the phones are closed that day.
  function dayAfter(c, n) {
    var t = new Date(Date.UTC(c.y, c.m - 1, c.d + n)), iso = t.toISOString().slice(0, 10), days = CFG.closedDays || {};
    var wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getUTCDay()], m = t.getUTCMonth() + 1, d = t.getUTCDate();
    return { wd: wd, label: wd + ' ' + m + '/' + d, work: wd !== 'Sat' && wd !== 'Sun', closed: days[iso] || days[iso.slice(5)] || movingHoliday(m, d, wd) };
  }
  // Holidays from day a to day b from now, in words: "today (Christmas Day)". Empty when there are none.
  function closedSoon(date, a, b) {
    var c = chicago(date), out = [];
    for (var n = a || 0; c && n <= (b == null ? 14 : b); n++) { var x = dayAfter(c, n); if (x.closed) out.push((n === 0 ? 'today' : n === 1 ? 'tomorrow' : x.label) + ' (' + x.closed + ')'); }
    return out.join(', ');
  }
  function phonesOpen(date) {
    var c = chicago(date);
    if (!c) return null;
    if (dayAfter(c, 0).closed) return false;
    if (['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(c.day) < 0) return false;
    return c.mins >= 8 * 60 && c.mins < 17 * 60;
  }
  function openLine(date) {
    var o = phonesOpen(date), c = chicago(date), off = c ? dayAfter(c, 0).closed : '';
    var soon = closedSoon(date, 1, 7), next = soon ? ' Phones will be closed ' + soon + '.' : ''; // so "are you open on Christmas" is right the days before, too
    if (o === true) return 'Phones are open right now.' + next;
    if (o === false) return 'Phones are closed ' + (off ? 'today (' + off + ')' : 'right now') + '. Send us a message and we’ll get back to you, or call during business hours.' + next;
    return '';
  }

  function topicScores(text) {
    var n = norm(text), out = [];
    TOPICS.forEach(function (t) {
      var s = 0;
      t.keys.forEach(function (k) { if (k[0].test(n)) s += k[1]; });
      if (s > 0) out.push({ id: t.id, score: s, soft: !!t.soft });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  // Customers talk to a bot like a person. The search wants the part, not the sentence.
  var FILLER = [
    // whole phrases first
    /\b(be |get |come |coming )?back in stock\b/g, /\b(re)?stock(ed)? (soon|again)\b/g, /\bwhen (will|would|is|are|do|does|can)\b/g,
    /\bhow (much|many)( is| are| for| does| do| would)?\b/g, /\bwhat('?s| is| are| do| does)?\b/g, /\bwhich\b/g,
    /\b(do|does|did|can|could|would|will|are|is|was) (you|u|ya|y'all|there|it|this|that|the|they|these|those|i|we)\b/g,
    /\b(you|u) (guys |all )?(have|carry|sell|stock|got|offer)\b/g,
    /\b(i'?m|i am|im|we'?re|we are) (looking|searching|shopping|trying) (for|to find)\b/g,
    /\b(looking|searching) for\b/g, /\bi (need|want|am after|would like|'?d like)\b/g, /\bi'?d like\b/g,
    /\b(show|find|get|give|tell) (me|us)\b/g, /\b(please|pls|plz|thanks|thank you|hello|hi|hey)\b/g,
    /\bprice (of|for|on|check)\b/g,
    /\b(in stock|available|availability|stock status|do you have|have any|got any)\b/g,
    /\b(carry|carries|sell|sells|offer|offers|fit|fits|fitting|fitment|compatible|compatibility)\b/g,
    /\b(best|good|great|better|recommend|recommended|recommendation|suggest|suggested|suggestion|should|prefer)\b/g,
    /\b(be|been|being|was|were|am|get|getting)\b/g,
    /\b(any|some|a|an|the|my|your|our|me|i|of|for|on|in|to|got|have|has|need|want|looking|part|parts|item|items|thing|things|stuff)\b/g
  ];
  function cleanQuery(text) {
    var q = norm(text);
    FILLER.forEach(function (re) { q = q.replace(re, ' '); });
    q = q.replace(/\s+/g, ' ').trim();
    if (q.replace(/[^a-z0-9]/g, '').length < 2) q = norm(text).trim();
    return q;
  }

  var GREET = /^\s*(hi|hello|hey|hiya|howdy|yo|sup|good (morning|afternoon|evening)|hi there|hello there)\b[\s!.?,]*(there|everyone|team|fierce)?[\s!.?,]*$/i;
  var THANKS = /^\s*(thanks|thank you|thx|ty|thank u|cheers|appreciate it|great thanks|perfect thanks|awesome thanks)\b[\s!.,a-z]{0,30}$/i;
  var BYE = /^\s*(bye|goodbye|good bye|see ya|see you|later|that'?s all|that is all|no thanks|nope|i'?m good|all set|nothing else)\b[\s!.,a-z]{0,20}$/i;
  var BOTQ = /\b(are you|r u|you a|is this) (a |an )?(real |actual |live )?(bot|robot|human|person|ai|machine|computer|chatbot)\b/i;
  var STOCKQ = /\b(in stock|available|availability|do you have|got any|have any|carry|stock)\b/i;
  var ADVICE = /\b(best|recommend|recommended|recommendation|suggest|suggestion|which one|what should i|better|good one)\b/i;

  // Words that belong to the question, not to a product. If nothing else is left, there is no product to look up.
  var QUESTION_WORDS = /\b(fit|fits|fitment|compatible|compatibility|work|works|with|on|back|stock|restock|restocked|backorder|backordered|order|eta|when|will|be|coming|soon|again|waiting|list|preorder|out|of|no|longer|available|interchangeable|interchange|that|need|do|get|more|have|what|how|why|does|mean|means|about|info|information|tell|explain|is|are|it|this|these|those|can|i|you|my|the|a|an)\b/g;
  function hasProductWords(raw) {
    var rest = cleanQuery(raw).replace(QUESTION_WORDS, ' ').replace(/\s+/g, ' ').trim();
    return rest.replace(/[^a-z0-9]/g, '').length >= 2;
  }

  // Decide what to do with a message. No browser, no search engine: that makes it easy to test.
  //   { kind: 'smalltalk', id } | { kind: 'topic', id } | { kind: 'search', q, fallback }
  function route(text) {
    var raw = String(text || '').trim();
    if (!raw) return { kind: 'empty' };
    if (BOTQ.test(raw)) return { kind: 'smalltalk', id: 'bot' };
    var scores = topicScores(raw);
    var top = scores[0];
    // Small talk only when the message has no real question in it ("thanks, where is my order" is a question).
    if (!top || top.score < 3) {
      if (GREET.test(raw)) return { kind: 'smalltalk', id: 'greet' };
      if (THANKS.test(raw)) return { kind: 'smalltalk', id: 'thanks' };
      if (BYE.test(raw)) return { kind: 'smalltalk', id: 'bye' };
    }
    var hasPart = PN.test(raw.replace(/\b\d{2,3}save\d{1,3}\b|\bsales? 20\d\d\b/gi, ' ')); // "does 100SAVE10 work" is about a code and "sale 2027" about a year, not a part number
    var words = norm(raw).trim().split(' ').length;
    if (top) {
      var topic = BY_ID[top.id];
      // A real FAQ question wins, unless a part number is in it (then the part is what they want).
      if (!topic.soft && !hasPart && top.score >= 3) return { kind: 'topic', id: top.id };
      if (!topic.soft && !hasPart && top.score >= 2 && words <= 8) return { kind: 'topic', id: top.id };
      // "Will it fit?" or "when is it back?" with no product named: answer the question.
      if (topic.soft && !hasPart && top.score >= 3 && !hasProductWords(raw)) return { kind: 'topic', id: top.id };
      // Weak or part-specific: look the product up first, and fall back to the topic if nothing is found.
      return { kind: 'search', q: cleanQuery(raw), fallback: top.id, ask: STOCKQ.test(raw), advice: ADVICE.test(raw) };
    }
    return { kind: 'search', q: cleanQuery(raw), fallback: null, ask: STOCKQ.test(raw), advice: ADVICE.test(raw) };
  }

  // Card numbers pass the Luhn check; part numbers almost never do.
  function looksLikeCard(text) {
    var runs = String(text || '').match(/(?:\d[ -]?){13,19}/g) || [];
    return runs.some(function (r) {
      var d = r.replace(/\D/g, ''), sum = 0, alt = false;
      if (d.length < 13 || d.length > 19) return false;
      for (var i = d.length - 1; i >= 0; i--) {
        var n = +d.charAt(i);
        if (alt) { n *= 2; if (n > 9) n -= 9; }
        sum += n; alt = !alt;
      }
      return sum % 10 === 0;
    });
  }
  function redact(s, max) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim();
    s = s.replace(/[^\s@]+@[^\s@]+/g, '[email]').replace(RC_CODE, '[code]');
    s = s.replace(/\+?\(?\d[\d\s().\-\/]{7,}\d/g, function (m) { return m.replace(/\D/g, '').length >= 10 ? '[number]' : m; });
    return s.slice(0, max || 80);
  }

  /* =====================================================================
   * 3. THE CHAT WINDOW (browser only)
   * ===================================================================== */

  var SVG = function (d, extra) { return '<svg viewBox="0 0 24 24" aria-hidden="true" ' + (extra || 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"') + '>' + d + '</svg>'; };
  var ICON = {
    chat: SVG('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.4 3.4a.6.6 0 0 1-1-.47V16A2.5 2.5 0 0 1 4 13.5z"/>'),
    close: SVG('<path d="M6 6l12 12M18 6 6 18"/>', 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"'),
    send: SVG('<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>', 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"'),
    phone: SVG('<path d="M6.6 3.5h2.7l1.5 4-2 1.3a10.5 10.5 0 0 0 5.4 5.4l1.3-2 4 1.5v2.7a2.3 2.3 0 0 1-2.5 2.3A15 15 0 0 1 4.3 6 2.3 2.3 0 0 1 6.6 3.5z"/>'),
    arrow: SVG('<path d="M5 12h14M13 6l6 6-6 6"/>', 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'),
    search: SVG('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
    truck: SVG('<path d="M3 6.5h11v9H3zM14 10h4l3 3v2.5h-7"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'),
    box: SVG('<path d="M12 3 4 7.2v9.6L12 21l8-4.2V7.2zM4 7.2l8 4.3 8-4.3M12 11.5V21"/>'),
    back: SVG('<path d="M9 7 4.5 11.5 9 16M5 11.5h9.5a5 5 0 0 1 0 10H12"/>'),
    tag: SVG('<path d="M3.5 12.2V4.5h7.7l9.3 9.3a1.6 1.6 0 0 1 0 2.3l-5.4 5.4a1.6 1.6 0 0 1-2.3 0z"/><circle cx="8" cy="9" r="1.2"/>'),
    cart: SVG('<path d="M3 4h2.4l2 10.2a1.5 1.5 0 0 0 1.5 1.2h8a1.5 1.5 0 0 0 1.5-1.1L20 8H6.2"/><circle cx="9.5" cy="19.2" r="1.3"/><circle cx="17" cy="19.2" r="1.3"/>'),
    check: SVG('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"'),
    up: SVG('<path d="M7 11v8H4v-8zM7 11l3.5-7a2 2 0 0 1 2 2.4L12 9.5h5.6a2 2 0 0 1 2 2.4l-1.3 6.3a2 2 0 0 1-2 1.6H7"/>'),
    down: SVG('<path d="M7 13V5H4v8zM7 13l3.5 7a2 2 0 0 0 2-2.4L12 14.5h5.6a2 2 0 0 0 2-2.4L18.3 5.8a2 2 0 0 0-2-1.6H7"/>'),
    reset: SVG('<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4.5v4h4"/>'),
    left: SVG('<path d="m14.5 6-6 6 6 6"/>'),
    right: SVG('<path d="m9.5 6 6 6-6 6"/>'),
    info: SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>'),
    clock: SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>')
  };

  var STORE_KEY = 'frcc2', AI_KEY = 'frcc2m', TEASE_KEY = 'frcc2t';
  var els = null, history = [], opened = false, busy = false, started = false;
  var aiMsgs = [], aiFails = 0, aiDown = false, aiDownAt = 0, turnTools = [], lastAsk = '', curQid = '';
  var CARD_ITEMS = [], cartQty = {};
  var SCRIPT_BASE = (function () { try { var s = document.currentScript; return s && s.src ? s.src.replace(/[^\/]*$/, '').replace(/\?.*$/, '') : ''; } catch (e) { return ''; } })() || 'https://fiercerc.github.io/frc-search/';

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function owner() { try { return root.localStorage.getItem('frcs-owner') === '1'; } catch (e) { return false; } }
  function reduceMotion() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function isMobile() { return !!(root.matchMedia && root.matchMedia('(max-width: 640px)').matches); }
  function track(name, params) {
    try {
      if (owner()) return;
      params = params || {};
      if (params.search_term != null) params.search_term = redact(params.search_term, 80);
      if (typeof root.gtag === 'function') root.gtag('event', name, params);
    } catch (e) { }
  }
  function save() {
    try {
      root.sessionStorage.setItem(STORE_KEY, JSON.stringify({ m: history.slice(-40) }));
      root.sessionStorage.setItem(AI_KEY, JSON.stringify(aiMsgs.slice(-10)));
    } catch (e) { }
  }
  function load() {
    try {
      var v = JSON.parse(root.sessionStorage.getItem(STORE_KEY) || 'null');
      var a = JSON.parse(root.sessionStorage.getItem(AI_KEY) || 'null');
      if (Array.isArray(a)) aiMsgs = a.filter(function (m) { return m && typeof m.content === 'string'; });
      return v && Array.isArray(v.m) ? v.m : [];
    } catch (e) { return []; }
  }

  // ---- hours line for the header ----
  function statusLine(date) {
    var c = chicago(date);
    if (!c) return { open: null, text: 'Ask about parts, shipping and more' };
    var today = dayAfter(c, 0), wk = today.work && !today.closed;
    if (wk && c.mins >= 480 && c.mins < 1020) return { open: true, text: 'Phones open until 5:00 PM Central' };
    // The next day the phones are answered: later today, or the first weekday that is not a holiday.
    var when = '';
    if (!(wk && c.mins < 480)) {
      for (var n = 1; n <= 14; n++) {
        var x = dayAfter(c, n);
        if (x.work && !x.closed) { when = n === 1 && c.day !== 'Sun' ? 'tomorrow' : n < 7 ? x.wd : x.label; break; }
      }
    }
    return { open: false, text: 'Phones closed · opens ' + (when ? when + ' ' : '') + '8:00 AM Central' };
  }

  function searchNow(q) {
    var S = root.FRCSearch;
    return S && typeof S.search === 'function' ? S.search(q, {}) : null;
  }
  // The store's search warms its product list in the background. Wait for it (up to ~8 seconds).
  function whenSearchReady(cb) {
    var tries = 0;
    (function poll() {
      var S = root.FRCSearch;
      if (S && S.engine) return cb(true);
      if (++tries > 40) return cb(false);
      setTimeout(poll, 200);
    })();
  }

  function scrollDown() {
    if (!els) return;
    // The welcome screen reads from the top; once the shopper has said something, follow the conversation.
    // After that, keep the shopper's latest question at the top so a long answer is read from its start, not its end.
    var users = els.log.querySelectorAll('.frcc-user'), last = users.length ? users[users.length - 1] : null;
    if (!last) { els.log.scrollTop = 0; return; }
    var bottom = els.log.scrollHeight - els.log.clientHeight, top = last.offsetTop - 10;
    els.log.scrollTop = Math.max(0, Math.min(bottom, top));
  }
  function showEl(el) {
    if (!els || !el) return;
    var need = el.offsetTop + el.offsetHeight + 12 - els.log.clientHeight;
    if (need > els.log.scrollTop) els.log.scrollTop = need;
  }
  function clearChips() { if (!els) return; Array.prototype.forEach.call(els.log.querySelectorAll('.frcc-chips, .frcc-fb'), function (n) { n.parentNode.removeChild(n); }); }

  // Bot words fade in one after another, so an answer reads as it arrives. Layout never moves because the words keep their space.
  function reveal(el) {
    if (reduceMotion() || !el) return;
    var nodes = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    while (w.nextNode()) { if (w.currentNode.nodeValue.trim()) nodes.push(w.currentNode); }
    var total = 0;
    nodes.forEach(function (n) { total += n.nodeValue.split(/\s+/).filter(Boolean).length; });
    var step = Math.min(22, 1000 / Math.max(total, 1)), i = 0;
    nodes.forEach(function (n) {
      var frag = document.createDocumentFragment();
      n.nodeValue.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        var s = document.createElement('span');
        s.className = 'frcc-w'; s.style.animationDelay = Math.round(i++ * step) + 'ms'; s.textContent = part;
        frag.appendChild(s);
      });
      n.parentNode.replaceChild(frag, n);
    });
  }

  function addUser(text, silent) {
    clearChips();
    var d = document.createElement('div');
    d.className = 'frcc-msg frcc-user';
    d.innerHTML = '<div class="frcc-bubble">' + esc(text) + '</div>';
    els.log.appendChild(d);
    if (!silent) { history.push({ u: text }); save(); lastQ = text; }
    scrollDown();
  }

  function chipsHtml(items) {
    if (!items || !items.length) return '';
    return '<div class="frcc-chips">' + items.map(function (c) {
      return '<button type="button" class="frcc-chip" data-chip="' + esc(c.id) + '">' + esc(c.label) + '</button>';
    }).join('') + '</div>';
  }
  // ---------------- order lookup (order number + the email on the order; goes to the order feed, never to the AI) ----------------
  function orderReady() { return !!(CFG.aiUrl && CFG.orderLookup !== false); }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function niceDay(d) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m && MONTHS[+m[2] - 1] ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) : ''; }
  function trackUrl(method, num) {
    var m = String(method || '').toLowerCase(), n = String(num || '').replace(/\s+/g, ''), q = encodeURIComponent(n);
    if (!n) return '';
    if (/\bups\b/.test(m) || /^1Z[0-9A-Z]{16}$/i.test(n)) return 'https://www.ups.com/track?tracknum=' + q;
    if (/fedex/.test(m)) return 'https://www.fedex.com/fedextrack/?trknbr=' + q;
    if (/canada post/.test(m)) return 'https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=' + q;
    if (/usps|postal|priority mail|first.?class|ground advantage/.test(m) || /^9\d{19,25}$/.test(n)) return 'https://tools.usps.com/go/TrackConfirmAction?tLabels=' + q;
    if (/^(\d{12}|\d{15})$/.test(n)) return 'https://www.fedex.com/fedextrack/?trknbr=' + q;
    return '';
  }
  function orderFormHtml() {
    return '<form class="frcc-order" novalidate><b>Look up my order</b>' +
      '<label><span>Order number</span><input name="order" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="FRC12345"></label>' +
      '<label><span>Email on the order</span><input name="email" type="email" autocomplete="email" spellcheck="false" maxlength="120" placeholder="you@example.com"></label>' +
      '<button type="submit" class="frcc-btn frcc-call"><span>Check status</span>' + ICON.arrow + '</button>' +
      '<small>Goes straight to our order system. It is not shared with the AI.</small>' +
      '<div class="frcc-order-out" role="status" aria-live="polite"></div></form>';
  }
  // What the customer sees for one answer from the order feed. Kept apart from the form so it can be checked on its own.
  function orderResultHtml(d, err, now) {
    var ph = '<a href="tel:' + esc(String(CFG.phone).replace(/\D/g, '')) + '">' + esc(CFG.phone) + '</a>';
    if (err === 'busy') return '<p>That is a lot of tries. Please call us at ' + ph + ' and we will look it up for you.</p>';
    if (err) return '<p>The order lookup is not available right now. Your order history is on your <a href="' + esc(LINKS.account[1]) + '">account page</a>, or call ' + ph + '.</p>';
    if (!d || !d.found) return '<p>I could not find an order with that number and email. Check both and try again, or call ' + ph + '.</p>';
    var head = '<p><b>Order ' + esc(d.order) + '</b>' + (niceDay(d.placed) ? ', placed ' + niceDay(d.placed) : '') + '</p>', ships = (d.shipments || []), body = '';
    ships.forEach(function (sh, i) {
      var u = trackUrl(sh.method, sh.tracking), label = (ships.length > 1 ? 'Box ' + (i + 1) + ': ' : '') + 'Shipped' + (niceDay(sh.shipped) ? ' ' + niceDay(sh.shipped) : '') + (sh.method ? ', ' + esc(sh.method) : '');
      body += '<div class="frcc-ship"><span>' + label + '</span>' + (sh.tracking ? (u ? '<a class="frcc-btn" href="' + esc(u) + '" target="_blank" rel="noopener" data-track="chat_tracking_click"><span>Track ' + esc(sh.tracking) + '</span>' + ICON.arrow + '</a>' : '<span class="frcc-trk">Tracking: ' + esc(sh.tracking) + '</span>') : '') + '</div>';
    });
    if (d.status === 'cancelled') return head + '<p>This order was cancelled. Questions? Call ' + ph + '.</p>';
    // The "tracking can take a day" note only helps for a box that shipped in the last few days.
    var newest = ships.map(function (x) { return Date.parse(x.shipped + 'T12:00:00Z'); }).filter(function (x) { return x === x; }).sort().pop();
    var fresh = newest != null && ((now || Date.now()) - newest) < 3 * 86400000;
    if (d.status === 'shipped') return head + (body || '<p>This order is marked shipped.</p>') + (fresh ? '<p>Tracking can take a day to update after the label is made.</p>' : '');
    if (d.status === 'partial') return head + body + '<p>Part of this order has shipped. The rest ships separately, and each box gets its own tracking email.</p>';
    if (d.status === 'new' || d.status === 'processing') return head + body + (d.pickup ? '<p>This order is marked for pickup. Questions about pickup? Call ' + ph + '.</p>' : '<p>We have your order and it has not shipped yet. You will get a tracking email for each box when it ships.</p>');
    return head + '<p>We found your order, but a person needs to check its status. Call ' + ph + '.</p>';
  }
  function showOrderForm() {
    if (!els) return;
    clearChips();
    addBot(orderFormHtml(), [], null);
    try { var f = els.log.querySelector('.frcc-order:last-of-type input[name=order]') || els.log.querySelectorAll('.frcc-order input[name=order]'); f = f.length != null ? f[f.length - 1] : f; if (f && f.focus) f.focus(); } catch (e) { }
    track('chat_order_form', {});
  }
  function submitOrder(form) {
    var out = form.querySelector('.frcc-order-out'), btn = form.querySelector('button[type=submit]');
    var order = String(form.elements.order.value || '').trim(), email = String(form.elements.email.value || '').trim();
    if (!/\d{3}/.test(order) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { out.innerHTML = '<p>Please enter your order number and the email you used on the order.</p>'; return; }
    if (form.getAttribute('data-busy')) return;
    form.setAttribute('data-busy', '1'); btn.disabled = true; out.innerHTML = '<p>Checking…</p>';
    var doneFn = function (html) { form.removeAttribute('data-busy'); btn.disabled = false; out.innerHTML = html; showEl(out); };
    fetch(String(CFG.aiUrl).replace(/\/+$/, '') + '/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order: order, email: email, test: owner() || undefined }), credentials: 'omit' })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (x) {
        track('chat_order_lookup', { result: x.status === 429 ? 'busy' : x.status !== 200 ? 'error' : x.j && x.j.found ? 'found' : 'not_found' });
        doneFn(x.status === 429 ? orderResultHtml(null, 'busy') : x.status !== 200 ? orderResultHtml(null, 'error') : orderResultHtml(x.j));
      }, function () { doneFn(orderResultHtml(null, 'error')); });
  }

  function linksHtml(keys, call) {
    var out = '';
    (keys || []).forEach(function (k) {
      var l = LINKS[k];
      if (k === 'order') { if (orderReady()) out += '<button type="button" class="frcc-btn frcc-call" data-order="1"><span>Look up my order</span>' + ICON.arrow + '</button>'; return; }
      if (l) out += '<a class="frcc-btn" href="' + esc(l[1]) + '"><span>' + esc(l[0]) + '</span>' + ICON.arrow + '</a>';
    });
    if (call) out += '<a class="frcc-btn frcc-call" href="tel:' + esc(String(CFG.phone).replace(/\D/g, '')) + '" data-track="chat_call_click">' + ICON.phone + '<span>Call ' + esc(CFG.phone) + '</span></a>';
    return out ? '<div class="frcc-links">' + out + '</div>' : '';
  }
  function followChips(ids) {
    return (ids || []).map(function (id) { var t = BY_ID[id]; return t ? { id: id, label: t.chip } : null; }).filter(Boolean);
  }
  var FB_REASONS = [['wrong_part', 'Wrong part or fitment'], ['no_answer', 'Didn’t answer my question'], ['not_found', 'Couldn’t find what I need'], ['wrong_info', 'Wrong or outdated info'], ['unclear', 'Hard to understand'], ['other', 'Something else']];
  var lastQ = '', lastA = '';
  function plain(html) { return String(html || '').replace(/<button[\s\S]*?<\/button>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim(); }
  // Thumbs go to Google Analytics, and (when the brain is on) to the Worker so Pete can read the question, the answer and the reason.
  function feedbackUrl() { return CFG.feedbackUrl || (CFG.aiUrl ? String(CFG.aiUrl).replace(/\/+$/, '') + '/feedback' : ''); }
  function newFid() { var a = '', i; for (i = 0; i < 20; i++) a += Math.floor(Math.random() * 16).toString(16); return a; }
  // fid ties a thumbs down to the optional note the shopper can add after it. then(canComment) runs once the Worker has answered.
  function sendFeedback(value, kind, reason, fid, then) {
    track('chat_feedback', { value: value, kind: kind, reason: reason || undefined });
    var url = feedbackUrl();
    if (!url || typeof fetch !== 'function') return;
    try {
      fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit', keepalive: true,
        body: JSON.stringify({ value: value, kind: kind, reason: reason || '', fid: fid || undefined, q: redact(lastQ, 300), a: redact(lastA, 700), page: String(root.location && root.location.pathname || '').slice(0, 120), test: owner() || undefined }) })
        .then(function (r) { return r.json(); }).then(function (d) { if (then) then(!!(d && d.ok && d.comments)); }).catch(function () { });
    } catch (e) { }
  }
  // The optional note after a thumbs down. Only the store's team reads it: it is never shown on the site and never sent to the AI.
  // The "website" box is a trap: people never see it, and anything that fills it in is dropped.
  function commentFormHtml(fid) {
    return '<form class="frcc-fbc" data-fid="' + esc(fid) + '" novalidate>' +
      '<label for="frcc-fbt-' + esc(fid) + '">Want to tell us what went wrong? (optional)</label>' +
      '<textarea id="frcc-fbt-' + esc(fid) + '" class="frcc-fbt" rows="2" maxlength="200" placeholder="For example: that part is for the 1.0, not the 2.0"></textarea>' +
      '<input class="frcc-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<div class="frcc-fbrow"><button type="submit" class="frcc-fbsend">Send note</button><span>Only our team sees this.</span></div></form>';
  }
  function sendComment(form) {
    var ta = form.querySelector('.frcc-fbt'), hp = form.querySelector('.frcc-hp'), text = String(ta && ta.value || '').trim(), url = feedbackUrl();
    if (!text) { if (ta) ta.focus(); return; }
    track('chat_feedback_note', {});
    try {
      if (url && typeof fetch === 'function') fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit', keepalive: true,
        body: JSON.stringify({ comment: redact(text, 200), fid: form.getAttribute('data-fid'), hp: String(hp && hp.value || '').slice(0, 40) || undefined }) }).catch(function () { });
    } catch (e) { }
    // One thank-you, not two: the first line becomes the confirmation and the box goes away.
    var box = form.parentNode, first = box.querySelector('span');
    if (first && first.className !== 'frcc-fbhelp') { first.className = 'frcc-fbdone'; first.textContent = 'Thanks, we got your note. It goes to our team so we can fix it.'; box.removeChild(form); }
    else { var done = root.document.createElement('span'); done.className = 'frcc-fbdone'; done.textContent = 'Thanks, we got your note.'; box.replaceChild(done, form); }
  }
  function feedbackHtml(kind) {
    return '<div class="frcc-fb" data-kind="' + esc(kind) + '"><span>Was this answer helpful?</span>' +
      '<button type="button" class="frcc-fbb" data-fb="up" aria-label="Yes, helpful">' + ICON.up + '</button>' +
      '<button type="button" class="frcc-fbb" data-fb="down" aria-label="No, not helpful">' + ICON.down + '</button></div>';
  }

  function addBot(html, chips, entry, silent, opts) {
    opts = opts || {};
    var d = document.createElement('div');
    d.className = 'frcc-msg frcc-bot';
    d.innerHTML = '<span class="frcc-av" aria-hidden="true">' + ICON.chat + '</span><div class="frcc-stack">' + html + (opts.fb && !silent ? feedbackHtml(opts.fb) : '') + '</div>';
    els.log.appendChild(d);
    if (!silent) Array.prototype.forEach.call(d.querySelectorAll('.frcc-bubble, .frcc-note span'), reveal);
    if (chips && chips.length) {
      var c = document.createElement('div');
      c.innerHTML = chipsHtml(chips);
      els.log.appendChild(c.firstChild);
    }
    if (entry && !silent) { history.push(entry); save(); lastA = plain(html); }
    scrollDown();
    return d;
  }
  function bubbles(paras, vars) {
    return paras.map(function (p) { return '<div class="frcc-bubble">' + fmt(p, vars) + '</div>'; }).join('');
  }
  function noteHtml(kind, text) {
    return '<div class="frcc-note is-' + kind + '">' + (kind === 'warn' ? ICON.clock : ICON.info) + '<span>' + text + '</span></div>';
  }

  // A car we have no parts list for (a brand we do not carry): never offer another car's parts as a maybe.
  var NO_LIST = 'We have no parts list for this vehicle. Use a search_parts result only if its own name names this vehicle, or if it is a universal item the customer asked for (tires, wheels, servo, motor, ESC, battery, oil, tools, general hardware). Never list or show parts made for another car as possible fits. If nothing qualifies, show no product cards: ask for the part number from their manual, which they can send here, email to sales@fiercercsolutions.com or call in.';
  // During a sale the theme carries a sale skin, the monthly coupon codes are paused, and the sale applies by itself at checkout.
  var SALE_NAMES = { blackfriday: 'Black Friday Sale', cybermonday: 'Cyber Monday Sale', holiday: 'Holiday Sale', newyear: 'New Year’s Sale' };
  function saleInfo() {
    if (CFG.sale) return CFG.sale.id ? CFG.sale : null;
    try { var m = /\bf26-sk-(blackfriday|cybermonday|holiday|newyear)\b/.exec(document.body.className); return m ? { id: m[1], name: SALE_NAMES[m[1]] } : null; } catch (e) { return null; }
  }
  // Team sponsorship: say the applications are open (with the deadline) only inside the window on the page.
  function sponsorWindow(t, now) {
    var w = t.window || {}, d = now || new Date(), day;
    try { day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { day = d.toISOString().slice(0, 10); }
    if (w.opens && w.until && day >= w.opens && day <= w.until) return 'Applications are **open until ' + w.label + '**.';
    return 'Applications are **closed right now**. We open them at the end of every year for the next season and announce it on our Facebook and Instagram. Resumes sent outside that window aren’t reviewed.';
  }
  function topicText(t, now) {
    if (t.id === 'sponsorship') { var wl = sponsorWindow(t, now); return t.text.map(function (p) { return p === '{window}' ? wl : p; }); }
    var sale = t.id === 'coupons' || t.id === 'sale' ? saleInfo() : null;
    if (!sale) return t.text;
    var d = saleDetail(sale, now), first;
    if (d.before) first = (d.prev ? 'Our **' + d.prev.name + '** runs through **' + d.prev.ends + '**: ' + d.prev.offer + '. It comes off automatically at checkout, no code needed. ' : '') +
      'Our **' + sale.name + '** starts **' + d.starts + '** and runs through **' + d.ends + '**: ' + d.offer + '.';
    else if (d.on) first = 'Our **' + sale.name + '** runs through **' + d.ends + '**: ' + d.offer + '. It comes off automatically at checkout, no code needed.';
    else if (d.past) first = 'Our **' + sale.name + '** was scheduled through ' + d.ends + '. If a sale discount still applies, it shows as its own line at checkout.';
    else first = 'Our **' + sale.name + '** is on now. The sale discount applies automatically at checkout, no code needed.';
    return [first,
      'Monthly coupon codes are paused during the sale and come back when it ends.',
      'Marked-down items are in the Clearance section.'];
  }
  // Until the New Year look is up, an AI answer that names a New Year's sale is swapped for the ready sale answer.
  function namesEarlySale(text) {
    if ((saleInfo() || {}).id === 'newyear') return false;
    var s = norm(text);
    return /\bnew[ -]year('?s?)?( day'?s?| eve'?s?)?( [\w-]+){0,2} (sales?|deals?|discounts?|specials?|promos?|promotions?|coupons?|event|savings)\b/.test(s) ||
      /\b(sales?|deals?|discounts?|specials?|promos?|promotions?)( [\w-]+){0,2} (for|in|on|at|around|during|after|into) (the |our )?new[ -]year/.test(s);
  }
  // The running sale's last day and discounts, while they are still true.
  function saleDetail(sale, now) {
    var x = sale && (CFG.saleDetails || {})[sale.id], c = x && chicago(now);
    if (!x || !c) return {};
    var day = c.y + '-' + ('0' + c.m).slice(-2) + '-' + ('0' + c.d).slice(-2);
    if (x.from && day < x.from) {
      var p = x.follows ? saleDetail({ id: x.follows }, now) : {};
      return { before: true, starts: x.starts, ends: x.ends, offer: x.offer, prev: p.on ? { name: SALE_NAMES[x.follows], ends: p.ends, offer: p.offer } : null };
    }
    return day <= x.until ? { on: true, ends: x.ends, offer: x.offer } : { past: true, ends: x.ends };
  }
  // During a sale the monthly codes are paused, so the coupons button would point at nothing useful.
  function topicLinks(t) {
    var l = t.links || [];
    return (t.id === 'coupons' || t.id === 'sale') && saleInfo() ? l.filter(function (k) { return k !== 'coupons'; }) : l;
  }
  function topicHtml(t) {
    var vars = { open: t.id === 'contact' ? openLine() : '' };
    var paras = topicText(t).filter(function (p) { return !(p === '{open}' && !vars.open); });
    return bubbles(paras, vars) + linksHtml(topicLinks(t), t.call);
  }

  function showTyping(then, ms) {
    var d = document.createElement('div');
    d.className = 'frcc-msg frcc-bot frcc-typing';
    d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<span class="frcc-av">F</span><div class="frcc-dots"><i></i><i></i><i></i></div><span class="frcc-status"></span>';
    els.log.appendChild(d);
    scrollDown();
    busy = true;
    setTimeout(function () {
      if (d.parentNode) d.parentNode.removeChild(d);
      busy = false;
      then();
    }, reduceMotion() ? 0 : (ms || 450));
    return d;
  }

  function showTopic(id, silent) {
    var t = BY_ID[id];
    if (!t) return;
    var go = function () {
      addBot(topicHtml(t), followChips(t.follow), { t: id }, silent, { fb: 't:' + id });
      track('chat_topic', { topic: id });
    };
    if (silent) go(); else showTyping(go, 380);
  }

  function showSmall(id) {
    var say = {
      greet: ['Hi there! What can I help you find? Type a part name or number, or pick a topic.'],
      thanks: ['You’re welcome! Anything else I can help with?'],
      bye: ['Thanks for stopping by Fierce RC Solutions!'],
      bot: ['I’m an automated assistant, not a person. I can look up parts and stock and answer questions about shipping, returns, coupons and more. For a real person, call {phone}.']
    }[id] || [''];
    showTyping(function () {
      addBot(bubbles(say) + (id === 'bot' ? linksHtml([], true) : ''), id === 'greet' || id === 'thanks' ? welcomeChips() : [], { x: id });
    }, 350);
  }

  function welcomeChips() {
    var a = [{ id: 'findpart', label: 'Find a part' }];
    ['shipping', 'tracking', 'returns', 'coupons', 'racecash', 'military', 'contact'].forEach(function (id) { a.push({ id: id, label: BY_ID[id].chip }); });
    return a;
  }

  var AI_EXAMPLES = ['Suspension arms for my MT48 2.0', 'Best shock oil for a 1/10 buggy on carpet?', 'Where is my order?'];
  function popularList() {
    var e = root.FRCSearch && root.FRCSearch.engine, p = e && e.popular && e.popular.length ? e.popular : ['EB48 2.2', 'Shock tower', 'Hobbywing ESC', 'Bearings', 'Servo'];
    return p.slice(0, 5);
  }
  function welcomeHtml() {
    var sale = saleInfo(), sd = saleDetail(sale);
    var tiles = [
      ['findpart', 'search', 'Find a part', 'Name or part #', ''],
      ['fitment', 'box', 'What fits?', 'By car model', ''],
      ['setup', 'info', 'Setup & tuning', 'Oils, gearing, tires', ''],
      ['tracking', 'truck', 'Track my order', 'Status & shipping', ''],
      ['returns', 'back', 'Returns', '30-day policy', ''],
      sale ? ['coupons', 'tag', sale.name, sd.before ? 'Starts ' + sd.starts : 'No code needed', ''] : ['coupons', 'tag', 'Coupons', 'Monthly codes', '']
    ];
    var qs = aiReady() ? AI_EXAMPLES : popularList();
    return '<div class="frcc-welcome">' +
      '<h2>How can we help?</h2>' +
      '<p>' + (aiReady() ? 'Ask about parts, fitment, setup or your order. I check our live stock, the kit parts lists and our store policies.' : 'Search our parts, check stock, or get a quick answer.') + '</p>' +
      '<div class="frcc-tiles">' + tiles.map(function (t) {
        return '<button type="button" class="frcc-tile' + t[4] + '" data-chip="' + t[0] + '"><i>' + ICON[t[1]] + '</i><b>' + esc(t[2]) + '</b><small>' + esc(t[3]) + '</small></button>';
      }).join('') + '</div>' +
      '<div class="frcc-try"><span>' + (aiReady() ? 'Try asking' : 'Popular searches') + '</span><div>' + qs.map(function (q) {
        return '<button type="button" class="frcc-chip" data-q="' + esc(q) + '">' + esc(q) + '</button>';
      }).join('') + '</div></div></div>';
  }
  function welcome(silent) {
    var d = document.createElement('div');
    d.className = 'frcc-msg frcc-hero';
    d.innerHTML = welcomeHtml();
    els.log.appendChild(d);
    if (!silent) { history.push({ w: 1 }); save(); }
    scrollDown();
  }

  // ---------------- product cards ----------------
  function imgSrc(it) {
    var img = it.t || it.i;
    return img ? (/^https?:|^\/\//.test(img) ? img : '/' + String(img).replace(/^\/+/, '')) : '';
  }
  function itemHref(it) {
    var u = it.u || '';
    return /^https?:|^\/\//.test(u) ? u : '/' + u.replace(/^\/+/, '');
  }
  function cardHtml(it, tag) {
    var ix = CARD_ITEMS.push(it) - 1;
    var on = it.q > 0;
    var sale = !!(it.o && it.x > 0 && it.x < it.p);
    var price = sale ? '<b class="frcc-now is-sale">' + money(it.x) + '</b><s>' + money(it.p) + '</s>' : '<b class="frcc-now">' + money(it.p) + '</b>';
    var src = imgSrc(it), href = itemHref(it);
    return '<article class="frcc-card frcc-row">' +
      '<a class="frcc-img" href="' + esc(href) + '" data-track="chat_product_click" data-sku="' + esc(it.s || '') + '" tabindex="-1" aria-hidden="true">' +
        (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" width="72" height="72">' : '') + '</a>' +
      '<div class="frcc-cbody"><span class="frcc-sku">' + (tag ? '<em>' + esc(tag) + '</em> · ' : '') + esc(it.s || '') + '</span>' +
        '<a class="frcc-cname" href="' + esc(href) + '" data-track="chat_product_click" data-sku="' + esc(it.s || '') + '">' + esc(it.n) + '</a>' +
        '<div class="frcc-prow">' + price + '<span class="frcc-stk ' + (on ? 'is-in' : 'is-out') + '">' + (on ? 'In stock' : 'Out of stock') + '</span>' +
        (on ? '<button type="button" class="frcc-add" data-ix="' + ix + '" aria-label="Add ' + esc(it.s || 'this part') + ' to cart"><span class="frcc-add-t">' + ICON.cart + '<em>Add</em></span><span class="frcc-add-d">' + ICON.check + '<em>Added</em></span></button>'
            : '<a class="frcc-add is-out" href="' + esc(href) + '">View</a>') +
      '</div></div></article>';
  }
  // Parts are a short stacked list: the first few, then "Show more" opens the rest in place. Nothing slides sideways.
  function railHtml(items, label, more) {
    var n = Math.max(1, +CFG.maxRows || 3), first = items.slice(0, n), rest = items.slice(n);
    var html = '<div class="frcc-rows">' + (label && items.length > 1 ? '<div class="frcc-railhead"><span>' + esc(label) + '</span></div>' : '') +
      first.map(function (it) { return cardHtml(it); }).join('');
    if (rest.length) html += '<div class="frcc-morerows" hidden>' + rest.map(function (it) { return cardHtml(it); }).join('') + '</div>' +
      '<button type="button" class="frcc-btn frcc-showmore" data-more="1"><span>Show ' + rest.length + ' more</span>' + ICON.right + '</button>';
    if (more) html += '<a class="frcc-btn" href="' + esc(more.href) + '"><span>See all ' + more.n + ' in store search</span>' + ICON.arrow + '</a>';
    return html + '</div>';
  }
  // Buttons for a kit's own documents (instruction manual and setup sheets), read from its product page.
  // Which of a kit's sheets belong to the team driver setups just given in the answer (matched on the driver's name and the sheet's month in the file name).
  function sheetFor(sh, picks) {
    var u = String(sh.url || '').toLowerCase().replace(/%20|[\s_]+/g, '-'), best = 0;
    (picks || []).forEach(function (x) {
      var names = String(x.driver || '').replace(/\b(jr|sr)\.?/gi, '').trim().toLowerCase().split(/\s+/), last = names[names.length - 1];
      if (!last || u.indexOf(last) < 0) return;
      var d = /(\d{1,2})\/(?:\d{1,2}\/)?(\d{4})/.exec(String(x.date || '')), ym = d ? d[2] + '-' + (d[1].length < 2 ? '0' : '') + d[1] : '';
      best = Math.max(best, ym && u.indexOf(ym) >= 0 ? 2 : 1);
    });
    return best;
  }
  function docsHtml(kit, picks) {
    if (!kit) return '';
    var rows = [];
    if (kit.manual) rows.push(['Instruction manual (PDF)', kit.manual]);
    // Factory baseline first, team driver sheets next, the blank sheet last; tidy "Click for ..." link wording.
    var rank = function (t) { return /\bblank\b/i.test(t) ? 2 : /\b(factory|baseline|kit setup|stock)\b/i.test(t) ? 0 : 1; };
    var sheets = (kit.sheets || []).map(function (sh, i) {
      var t = String(sh.title || '').replace(/^\s*click (here )?(for|to (open|view|download))\s+(the\s+)?/i, '').replace(/\s+/g, ' ').trim();
      // pi: which of the setups just given this sheet belongs to, so the first one named in the answer gets the first button.
      var hit = sheetFor(sh, picks), pi = 99;
      (picks || []).forEach(function (x, n) { if (pi === 99 && hit && sheetFor(sh, [x]) === hit) pi = n; });
      return { t: t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Setup sheet', url: sh.url, r: hit ? -hit : rank(sh.title || ''), i: i, pi: pi };
    });
    // When the answer gave a driver's setup, that driver's sheet comes first; an exact month match beats a name-only match.
    if (sheets.some(function (x) { return x.r === -2; })) sheets.forEach(function (x) { if (x.r === -1) x.r = 1; });
    sheets.sort(function (a, b) { return a.r - b.r || a.pi - b.pi || a.i - b.i; });
    sheets.slice(0, 3).forEach(function (sh) { rows.push([sh.t + (/\.(?:jpe?g|png)(?:$|[?#])/i.test(sh.url) ? ' (image)' : ' (PDF)'), sh.url]); });
    if (kit.url && (kit.sheets || []).length > 3) rows.push(['All setup sheets for this kit', kit.url]);
    if (!rows.length) return '';
    return '<div class="frcc-links">' + rows.map(function (r) { return '<a class="frcc-btn" href="' + esc(r[1]) + '" target="_blank" rel="noopener" data-track="chat_doc_click"><span>' + esc(r[0]) + '</span>' + ICON.arrow + '</a>'; }).join('') + '</div>';
  }

  // ---------------- add to cart (the same request the store's own button sends) ----------------
  function paintCart(n, subtotal) {
    Array.prototype.forEach.call(document.querySelectorAll('.minicart-items'), function (el) { el.textContent = String(n); });
    if (subtotal != null) Array.prototype.forEach.call(document.querySelectorAll('.minicart-subtotal'), function (el) { el.textContent = '$' + (Math.round(subtotal * 100) % 100 === 0 ? String(Math.round(subtotal)) : subtotal.toFixed(2)); });
    var b = document.querySelector('.frcs-cart-badge');
    if (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = n < 1; }
  }
  function refreshCart() {
    if (!root.jQuery) return;
    root.jQuery.ajax({
      url: '/frontapi.asp', data: { module: 'cartajax' }, dataType: 'json', type: 'GET', cache: false,
      success: function (r) {
        var list = r && r.ItemsInCart;
        if (!list || !list.length) return;
        var n = 0, sub = 0;
        list.forEach(function (x) { var q = parseInt(x.qty, 10) || 0; n += q; sub += (parseFloat(x.price) || 0) * q; });
        paintCart(n, sub);
        toast('Added to cart', n + (n === 1 ? ' item' : ' items') + ' · ' + money(sub));
      }
    });
  }
  var toastTimer = 0;
  function toast(msg, sub, warn) {
    if (!els) return;
    var t = els.toast;
    t.className = 'frcc-toast' + (warn ? ' is-warn' : '');
    t.innerHTML = '<span class="frcc-toast-i">' + (warn ? ICON.info : ICON.check) + '</span><span class="frcc-toast-t"><b>' + esc(msg) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
      (warn ? '' : '<a href="/view_cart.asp" data-track="chat_view_cart">View cart</a>');
    t.hidden = false;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); setTimeout(function () { t.hidden = true; }, 220); }, 6000);
  }
  function addToCart(it, btn) {
    if (!it || !btn || btn.classList.contains('is-busy')) return;
    var href = itemHref(it);
    if (!(it.q > 0) || typeof root.get_product !== 'function' || !root.jQuery) { root.location.href = href; return; }
    btn.classList.add('is-busy');
    track('add_to_cart', { currency: 'USD', value: it.o && it.x > 0 && it.x < it.p ? it.x : it.p, items: [{ item_id: it.s || String(it.c), item_name: it.n, quantity: 1 }] });
    setTimeout(function () {
      var t = null;
      try { t = root.get_product(it.c, 0); } catch (e) { }
      var fail = function () { btn.classList.remove('is-busy'); root.location.href = href; };
      if (!t) return fail();
      var link = t.ProductLink ? (/^https?:\/\//.test(t.ProductLink) ? t.ProductLink : '/' + t.ProductLink) : href;
      var stock = parseInt(t.Stock, 10), inv = parseInt(t.InventoryControl, 10), invAll = parseInt(t.InventoryControlGlobal, 10);
      if (stock <= 0 && (inv !== -1 ? inv === 3 : invAll === 3)) { root.location.href = '/product.asp?itemid=' + it.c; return; }
      var hasOpts = false;
      try { hasOpts = !!(t.OptionSetList && JSON.parse(t.OptionSetList).length > 0); } catch (e) { }
      // Parts with size or colour choices need the product page so the shopper can pick.
      if (hasOpts || t.IsOptionRequiredForCategory || t.HasCategoryWideProductOptions) { root.location.href = link; return; }
      var fd = new FormData();
      fd.append('item_id', t.CatalogID); fd.append('itemid', t.SKU); fd.append('category_id', 0); fd.append('std_price', t.Price); fd.append('qty-0', 1);
      root.jQuery.ajax({
        url: '/frontapi.asp?module=addcartajax&ajaxadd=1', dataType: 'json', type: 'POST', cache: false, contentType: false, processData: false, data: fd,
        success: function (r) {
          btn.classList.remove('is-busy');
          if (!r || Number(r.AddedToCart) !== 1) {
            if (r && /[?&]error=28(&|$)/.test(r.errorurl || '')) { toast('No more in stock to add', 'You may already have them all in your cart.', true); return; }
            root.location.href = (r && r.errorurl) || link; return;
          }
          cartQty[it.c] = (cartQty[it.c] || 0) + 1;
          btn.classList.add('is-done');
          var em = btn.querySelector('.frcc-add-d em'); if (em) em.textContent = cartQty[it.c] > 1 ? cartQty[it.c] + ' in cart' : 'In cart';
          toast('Added to cart');
          refreshCart();
        },
        error: fail
      });
    }, 30);
  }

  // ---------------- search (rules) ----------------
  function resultsHref(q) { return CFG.resultsPath + '?' + CFG.queryParam + '=' + encodeURIComponent(q); }

  function showSearch(plan, userText) {
    var go = function (ready) {
      var res = ready ? searchNow(plan.q) : null;
      var hits = res && res.hits ? res.hits : [];
      if (!ready) {
        addBot(bubbles(['I’m still loading the product list. You can search the whole store here:']) +
          '<div class="frcc-links"><a class="frcc-btn" href="' + esc(resultsHref(plan.q)) + '"><span>Search for “' + esc(plan.q) + '”</span>' + ICON.arrow + '</a></div>',
          [], { s: plan.q });
        return;
      }
      if (!hits.length) {
        if (plan.fallback) { showTopic(plan.fallback); return; }
        track('chat_no_result', { search_term: plan.q });
        var q = /\?|^(what|why|how|when|where|who|can|could|do|does|is|are|will|should)\b/i.test(userText) ? 'I’m not sure about that one.' : 'I couldn’t find “' + plan.q + '”.';
        addBot(bubbles([q + ' Try a part number, a brand, or fewer words. If it’s something we don’t list, we take **special orders**, and a person can help: call {phone}.']) +
          linksHtml(['contact'], true), followChips(['shipping', 'returns', 'special']), { s: plan.q, n: 1 }, false, { fb: 'noresult' });
        return;
      }
      var shown = hits.slice(0, Math.max(1, +CFG.maxCards || 8));
      var intro;
      var lead = res.exactSku || (hits.length === 1 ? hits[0] : null);
      if (plan.ask && lead) intro = (lead.q > 0 ? 'Good news, it’s **in stock**:' : 'That one is **out of stock** right now:');
      else if (res.exactSku) intro = 'That’s a match for part number **' + (res.exactSku.s || plan.q.toUpperCase()) + '**.';
      else if (res.corrected) intro = 'Showing results for “' + res.corrected + '”.';
      else intro = hits.length === 1 ? 'Here’s what I found:' : 'I found **' + hits.length + ' matches**. Top picks:';
      var rail = railHtml(shown, '', hits.length > shown.length ? { n: hits.length, href: resultsHref(plan.q) } : null);
      var note = '';
      if (plan.fallback === 'fitment' || /\b(fit|fits|compatib)/i.test(userText)) note = noteHtml('info', esc(MANUAL_LINE));
      else if (plan.advice) note = noteHtml('info', fmt('I can show you what we carry, but I can’t pick the best one for you. For a personal recommendation, call {phone} or send us a message.'));
      else if (shown[0] && !(shown[0].q > 0)) note = noteHtml('warn', fmt('Out of stock? On the product page, click **Put me on the Waiting List** and we will email you when it is available.'));
      addBot('<div class="frcc-bubble">' + fmt(intro) + '</div>' + rail + note, [{ id: 'findpart', label: 'Search again' }, { id: 'contact', label: 'Talk to a person' }], { s: plan.q }, false, { fb: 'search' });
      track('chat_search', { search_term: plan.q, search_results: hits.length });
    };
    showTyping(function () {
      if (root.FRCSearch && root.FRCSearch.engine) go(true);
      else whenSearchReady(go);
    }, 420);
  }

  // ---------------- the AI brain (optional; needs aiUrl) ----------------
  function aiReady() {
    if (aiDown && Date.now() - aiDownAt > 180000) { aiDown = false; aiFails = 0; }
    return !!(CFG.aiUrl && !aiDown);
  }

  // Box-stock factory setups read from the manufacturers' baseline sheets (site/setups.json), keyed by kit part number.
  var setupsP = null;
  function loadSetups() {
    if (!setupsP) setupsP = (typeof fetch === 'function' ? fetch(CFG.setupsUrl || (SCRIPT_BASE + 'setups.json?v=' + Math.floor(Date.now() / 600000))).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }) : Promise.resolve(null));
    return setupsP;
  }
  var manualsP = null;
  function loadManuals() {
    if (!manualsP) {
      manualsP = (typeof fetch === 'function' ? fetch(CFG.manualsUrl || (SCRIPT_BASE + 'manuals.json')).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }) : Promise.resolve(null));
    }
    return manualsP;
  }
  function engineReady() { return new Promise(function (res) { whenSearchReady(function (ok) { res(ok ? root.FRCSearch.engine : null); }); }); }
  function keyOf(s) { return norm(s).replace(/[^a-z0-9]/g, ''); }
  function compact(it) {
    var o = { sku: it.s, name: it.n, price: it.p, in_stock: it.q > 0 };
    if (it.o && it.x > 0 && it.x < it.p) o.sale_price = it.x;
    return o;
  }
  var skuIdx = null, skuIdxFor = null;
  function itemBySku(E, sku) {
    if (E && E.items && E.items.length) {
      if (skuIdxFor !== E.items) { skuIdx = Object.create(null); E.items.forEach(function (it) { skuIdx[String(it.s).toLowerCase()] = it; }); skuIdxFor = E.items; }
      return skuIdx[String(sku).toLowerCase()] || null;
    }
    var res = E.search(String(sku), {}), want = String(sku).toLowerCase();
    var hit = res && res.exactSku && String(res.exactSku.s).toLowerCase() === want ? res.exactSku : null;
    if (!hit && res && res.hits) for (var i = 0; i < res.hits.length; i++) if (String(res.hits[i].s).toLowerCase() === want) { hit = res.hits[i]; break; }
    return hit;
  }
  // Which vehicle in the catalog does the customer mean? The catalog tags every part with the vehicles it fits (E.veh is the list of
  // vehicle names). Returns { pick: index or null, all: [indexes] }. More than one match and no clear winner means "ask which one".
  var VEH_STOP = { rc: 1, kit: 1, the: 1, a: 1, my: 1, for: 1, and: 1 };
  function vtoks(s) { return norm(s).split(/[^a-z0-9.\/]+/).filter(function (w) { return w && !VEH_STOP[w]; }); }
  function findVehicles(E, text) {
    var veh = (E && E.veh) || [], qt = vtoks(text), out = [];
    if (!qt.length || !veh.length) return { pick: null, all: [] };
    // a vehicle written "B6.4/D" also answers to "B6.4"
    var sets = veh.map(function (v) { var out = []; vtoks(v).forEach(function (w) { out.push(w); if (w.indexOf('/') > 0) w.split('/').forEach(function (x) { if (x) out.push(x); }); }); return out; });
    sets.forEach(function (st, i) { if (qt.every(function (t) { return st.indexOf(t) >= 0; })) out.push(i); });
    if (!out.length) {
      var k = keyOf(text);
      if (k.length >= 5) veh.forEach(function (v, i) { if (keyOf(v).indexOf(k) >= 0) out.push(i); });
    }
    if (out.length === 1) return { pick: out[0], all: out };
    if (out.length > 1) {
      var min = Math.min.apply(null, out.map(function (i) { return sets[i].length; }));
      var least = out.filter(function (i) { return sets[i].length === min; });
      if (least.length === 1) return { pick: least[0], all: least.concat(out.filter(function (i) { return i !== least[0]; })) };
    }
    return { pick: null, all: out };
  }
  // ---------------- live store knowledge: kit pages and the Help page ----------------
  function stripTags(h) {
    return String(h || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;|&#8217;|&rsquo;|&lsquo;/g, '’').replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
  }
  function attrOf(tag, name) { var m = new RegExp('\\b' + name + '\\s*=\\s*"([^"]*)"', 'i').exec(tag); return m ? m[1] : ''; }
  // A kit's product page carries its Replacement Parts and Option Parts lists, its instruction manual and its setup sheets.
  function parseKitPage(html) {
    html = String(html || '');
    var out = { replacement: [], option: [], manual: '', sheets: [] };
    var starts = [], bre = /<div\b[^>]*class="frcp"[^>]*>/gi, bm;
    while ((bm = bre.exec(html))) starts.push(bm.index);
    starts.forEach(function (at, i) {
      var nextTab = html.indexOf('r-tabs-panel', at), nav = html.indexOf('</nav>', at);
      var end = Math.min(starts[i + 1] || html.length, nextTab > 0 ? nextTab : html.length, nav > 0 ? nav : html.length), seg = html.slice(at, end);
      // which tab is this list in? (the tab menu links to #tab-N)
      var before = html.slice(0, at), ids = before.match(/id="(tab-\d+)"/g), kind = i === 0 ? 'replacement' : 'option';
      if (ids && ids.length) {
        var id = /"(tab-\d+)"/.exec(ids[ids.length - 1])[1], lab = new RegExp('href="#' + id + '"[^>]*>([\\s\\S]{0,80}?)</a>', 'i').exec(html);
        if (lab) kind = /option/i.test(lab[1]) ? 'option' : /replace|spare|parts list/i.test(lab[1]) ? 'replacement' : kind;
      }
      var re = /<tr\b([^>]*data-sku[^>]*)>([\s\S]*?)<\/tr>/gi, m;
      while ((m = re.exec(seg))) {
        var sku = attrOf(m[1], 'data-sku'), ds = /class="ds"[^>]*>([\s\S]*?)<\/td>/i.exec(m[2]);
        if (sku) out[kind].push({ s: sku, n: stripTags(ds ? ds[1] : ''), q: attrOf(m[1], 'data-in') === '1' });
      }
    });
    var si = html.indexOf('frc-setup-sheets'), sEnd = -1;
    if (si >= 0) { sEnd = html.indexOf('r-tabs-panel', si); if (sEnd < 0) sEnd = Math.min(html.length, si + 20000); }
    // Setup sheets are PDFs or, for some brands, images. A button may hold several lines (driver / event and date / conditions):
    // the first two make the title.
    var are = /<a\b([^>]*href="[^"]*\.(?:pdf|jpe?g|png)[^"]*"[^>]*)>([\s\S]*?)<\/a>/gi, a;
    while ((a = are.exec(html))) {
      var href = attrOf(a[1], 'href'), isImg = /\.(?:jpe?g|png)(?:$|[?#])/i.test(href), inSheets = si >= 0 && a.index > si && a.index < sEnd;
      if (isImg && !inSheets) continue;
      var sps = a[2].match(/<span[^>]*>[\s\S]*?<\/span>/gi) || [];
      var parts = sps.slice(0, 2).map(function (x) { return stripTags(x.replace(/\s*(?:&middot;|&#183;|\u00b7)\s*/g, ', ')).replace(/^[^A-Za-z0-9(]+/, '').trim(); }).filter(Boolean);
      if (parts.length > 1 && /\b(factory|baseline|blank|kit setup)\b/i.test(parts[0])) parts = parts.slice(0, 1);
      var title = (parts.length ? parts.join(', ') : stripTags(a[2]).replace(/^[^A-Za-z0-9(]+/, '')).slice(0, 80);
      if (inSheets) { if (out.sheets.length < 16 && title) out.sheets.push({ title: title, url: href }); }
      else if (!out.manual && /instruction|manual/i.test(title + ' ' + href)) out.manual = href;
    }
    return out;
  }
  // The Help & FAQ page is the store's approved wording. Each question is a <details> with a <summary>.
  function parseFaq(html) {
    var out = [], re = /<details\b([^>]*)>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi, m;
    while ((m = re.exec(String(html || '')))) out.push({ q: stripTags(m[2]), a: stripTags(m[3]).slice(0, 700), cpn: /frcq-cpn/.test(m[1]) });
    return out;
  }
  var FAQ_STOP = { the: 1, and: 1, you: 1, your: 1, for: 1, can: 1, how: 1, what: 1, doe: 1, with: 1, that: 1, thi: 1, are: 1, have: 1, from: 1, order: 1 };
  function faqMatches(faq, question, sale) {
    var qw = partWords(question).filter(function (w) { return w.length > 2 && !FAQ_STOP[w]; });
    if (!qw.length) return [];
    return (faq || []).filter(function (f) { return !(sale && f.cpn); }).map(function (f) {
      var ql = f.q.toLowerCase(), al = f.a.toLowerCase(), sc = 0;
      qw.forEach(function (w) { if (ql.indexOf(w) >= 0) sc += 2; else if (al.indexOf(w) >= 0) sc += 1; });
      return { f: f, sc: sc };
    }).filter(function (x) { return x.sc >= Math.min(3, qw.length * 2); }).sort(function (a, b) { return b.sc - a.sc; }).slice(0, 3).map(function (x) { return { question: x.f.q, answer: x.f.a }; });
  }
  // Which product is the kit itself? Its page holds the lists. Kits are matched by model name ("MT48 2.0", "RC10B7.1D" or "B7.1D",
  // "MBX8TR ECO"), and only an exact model match is used, so a near miss never shows another car's parts list.
  var KIT_BRAND = /^\s*(tekno rc|tekno|team associated|associated|mugen seiki|mugen|hb racing|hb|sparko rc|sparko)\s+/i;
  var KIT_TAIL = /^(1\/\d+(th)?|team|classic|kit|4wd|2wd|4x4|competition|performance|electric|nitro|pro|lightweight|ce|off-?road|\(.*|w\/.*)$/i;
  function modelKeys(text) {
    var k = keyOf(String(text || '').replace(KIT_BRAND, '').replace(/\b(my|the|a|an|for|kit|rc car|car|buggy|truggy|truck)\b/gi, ' '));
    var out = k ? [k] : [];
    if (/^rc10/.test(k) && k.length > 5) out.push(k.slice(4));
    return out;
  }
  var kitList = null, kitListFor = null;
  function kitItems(E) {
    if (kitListFor === E.items && kitList) return kitList;
    kitList = []; kitListFor = E.items;
    E.items.forEach(function (it) {
      // A kit says "Kit" in its name, or (HB Racing and a few others) is a whole 1/8 or 1/10 vehicle from a kit brand with no "Kit" in the name.
      var isKit = /\bkit\b/i.test(it.n) && it.p >= 150, isCar = it.p >= 300 && /\b1\/(8|10)(th)?\b/i.test(it.n) && /\b(buggy|truggy|truck)\b/i.test(it.n);
      if (!(isKit || isCar) || !KIT_BRAND.test(it.n)) return;
      var toks = String(it.n).replace(KIT_BRAND, '').split(/\s+/), model = [];
      while (toks.length && /^1\/\d+/.test(toks[0])) toks.shift();
      for (var i = 0; i < toks.length && !KIT_TAIL.test(toks[i]); i++) model.push(toks[i]);
      var keys = modelKeys(model.join(' '));
      if (keys.length) kitList.push({ it: it, keys: keys });
    });
    return kitList;
  }
  function findKitItem(E, vi, text) {
    if (!E || !E.items) return null;
    var want = modelKeys(text);
    if (vi != null && E.veh && E.veh[vi]) want = want.concat(modelKeys(E.veh[vi]));
    if (!want.length) return null;
    var hits = kitItems(E).filter(function (k) { return k.keys.some(function (x) { return want.indexOf(x) >= 0; }); });
    if (hits.length) return hits[0].it;
    // The name came with extra words ("RC8B4.2e (electric)", "EB48 2.2 electric buggy", "team kit"): look for a kit whose whole model
    // name appears as a run of words in the text, longest run first. "electric" or "nitro" in the text picks between a model's two versions.
    var toks = String(text || '').replace(/[()\[\],;:!?]/g, ' ').split(/\s+/).filter(Boolean), list = kitItems(E), found = null;
    for (var n = Math.min(5, toks.length); n >= 1 && !found; n--) {
      for (var i = 0; i + n <= toks.length && !found; i++) {
        var key = keyOf(toks.slice(i, i + n).join(' '));
        if (key.length < 2) continue;
        var m = list.filter(function (k) { return k.keys.indexOf(key) >= 0; });
        if (m.length) found = { it: m[0].it, key: key };
      }
    }
    if (found) {
      var wantsE = /\b(electric|eco|brushless)\b/i.test(text), wantsN = /\b(nitro|gas|engine)\b/i.test(text), isE = /\b(electric|eco)\b|\de\b/i.test(found.it.n);
      if (wantsE && !isE) { var ev = list.filter(function (k) { return k.keys.indexOf(found.key + 'e') >= 0 || k.keys.indexOf(found.key + 'eco') >= 0; }); if (ev.length === 1) return ev[0].it; }
      if (wantsN && isE) { var nv = list.filter(function (k) { return k.keys.some(function (x) { return x + 'e' === found.key || x + 'eco' === found.key; }); }); if (nv.length === 1) return nv[0].it; }
      return found.it;
    }
    // No exact name: accept the electric version of the same model ("RC8B4.1" for the RC8B4.1e), and only when exactly one kit fits.
    // Other trailing letters are different cars (MBX8 vs MBX8R), so they never match.
    var near = kitItems(E).filter(function (k) { return k.keys.some(function (x) { return want.some(function (w) { return w.length >= 4 && x === w + 'e' && /\d$/.test(w); }); }); });
    return near.length === 1 ? near[0].it : null;
  }
  var pageCache = {}, kitCache = {}, faqP = null, lastKit = null, lastDrivers = [];
  function getText(url) {
    if (!pageCache[url]) pageCache[url] = (typeof fetch === 'function' ? fetch(url).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }) : Promise.resolve(''));
    return pageCache[url];
  }
  function loadKitPage(E, vi, text) {
    if (!CFG.kitPages || !E) return Promise.resolve(null);
    var it = findKitItem(E, vi, text);
    if (!it) return Promise.resolve(null);
    if (!kitCache[it.s]) {
      kitCache[it.s] = getText(itemHref(it)).then(function (h) {
        var k = parseKitPage(h); k.sku = it.s; k.name = it.n; k.url = itemHref(it);
        return (k.replacement.length || k.option.length || k.manual || k.sheets.length) ? k : null;
      });
    }
    return kitCache[it.s];
  }
  function loadFaq() { if (!faqP) faqP = getText(LINKS.help[1]).then(parseFaq); return faqP; }
  // A product's specs, from the Description tab of its own page on our site (the div with itemprop="description" inside #tab-1;
  // the short description above the price carries the same itemprop and is used only when the tab is missing).
  // Returned as plain lines, so a spec list like "Operating Voltage: 4.8V - 7.4V" keeps one spec per line.
  // Our product pages often take 3 to 12 seconds to come back from Shift4Shop, so wait up to 12 seconds for one before giving up.
  var SPEC_MAX = 2000, SPEC_WAIT = 12000;
  // Index where the div whose opening tag ends at `from` closes (nested divs counted), or `limit` if it never does.
  function divClose(html, from, limit) {
    var dre = /<(\/?)div\b[^>]*>/gi, d, depth = 0;
    dre.lastIndex = from;
    while ((d = dre.exec(html)) && d.index < limit) { if (d[1]) { if (depth === 0) return d.index; depth--; } else depth++; }
    return limit;
  }
  // Store pages write ranges and sizes with entities ("6.0V&ndash;8.4V", "40&times;20mm"): keep them as "-" and "x" so a spec
  // never loses its meaning, and decode any numeric entity instead of dropping it.
  var SPEC_ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', deg: '°', ndash: '-', mdash: '-', minus: '-', times: 'x',
    plusmn: '±', micro: 'µ', frac12: '½', frac14: '¼', frac34: '¾', rsquo: '’', lsquo: '’', ldquo: '"', rdquo: '"', hellip: '...',
    bull: '•', middot: '·', reg: '®', trade: '™', copy: '©', ohm: 'Ω', sup2: '²', sup3: '³', asymp: '≈', le: '≤', ge: '≥' };
  function decodeEnt(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, function (all, e) {
      if (e.charAt(0) === '#') {
        var n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (n === 8211 || n === 8212 || n === 8722) return '-';
        if (n === 215) return 'x';
        if (n === 160) return ' ';
        try { return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' '; } catch (er) { return ' '; }
      }
      return Object.prototype.hasOwnProperty.call(SPEC_ENT, e) ? SPEC_ENT[e] : (SPEC_ENT[e.toLowerCase()] || ' ');
    });
  }
  function parseSpecs(html, max) {
    html = String(html || '');
    var tab = html.search(/<div\b[^>]*\bid="tab-1"[^>]*>/i), tabStart = -1, tabEnd = -1, start = -1, end = -1, m;
    if (tab >= 0) { tabStart = html.indexOf('>', tab) + 1; tabEnd = divClose(html, tabStart, html.length); }
    // Reviews also use itemprop="description"; nothing inside a review is ever read as our specs.
    var reviews = [], rre = /<div\b[^>]*itemprop="review"[^>]*>/gi;
    while ((m = rre.exec(html))) { var rs = m.index + m[0].length; reviews.push([m.index, divClose(html, rs, html.length)]); }
    var inReview = function (i) { return reviews.some(function (r) { return i >= r[0] && i < r[1]; }); };
    var re = /<div\b[^>]*itemprop="description"[^>]*>/gi, first = -1;
    while ((m = re.exec(html))) {
      if (/review/i.test(m[0]) || inReview(m.index)) continue;
      var at = m.index + m[0].length;
      if (tab >= 0) { if (m.index > tab && m.index < tabEnd) { start = at; break; } continue; }
      if (first < 0) first = at;
    }
    if (start >= 0) end = divClose(html, start, Math.min(html.length, start + 40000));
    else if (tab >= 0) { start = tabStart; end = Math.min(tabEnd, start + 40000); } // the Description tab with no itemprop block: read the tab itself
    else if (first >= 0) { start = first; end = divClose(html, start, Math.min(html.length, start + 40000)); } // no tabs: the short description
    if (start < 0) return null; // no description on the page (or not our product page): "could not read", not "lists no specs".
    var seg = html.slice(start, end);
    var text = decodeEnt(seg.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<li\b[^>]*>/gi, '\n- ').replace(/<br\s*\/?>|<\/(p|div|li|ul|ol|h[1-6]|tr|table)>/gi, '\n').replace(/<\/t[dh]>/gi, ' ').replace(/<[^>]+>/g, ' '));
    var lines = text.split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(function (l) { return l && l !== '-'; });
    return fitSpecs(lines, max || SPEC_MAX);
  }
  // Long descriptions: keep the opening, then the spec list (from its "Specifications" heading, or "Features" when there is
  // none). With no heading, keep the lines that carry numbers and units, since those are the specs.
  function fitSpecs(lines, max) {
    var out = lines.join('\n');
    if (out.length <= max) return out;
    var head = '', i, h = -1;
    for (i = 0; i < lines.length && h < 0; i++) if (/^(tech(nical)?\s+)?(specifications?|specs)\b.{0,25}$/i.test(lines[i])) h = i;
    for (i = 0; i < lines.length && h < 0; i++) if (/^(key\s+)?features\b.{0,25}$/i.test(lines[i])) h = i;
    for (i = 0; i < lines.length && head.length < 350; i++) head += (head ? '\n' : '') + lines[i];
    head = head.slice(0, 450);
    var rest = h >= 0 ? lines.slice(Math.max(h, i)) : lines.slice(i).filter(function (l) { return /\d\s*(v|a|mah|kv|mm|g|oz|kg|t|s|sec|ms|hz|in|"|°|%)\b|\d+\s*(-|to)\s*\d+\s*s\b|:\s*\S/i.test(l); });
    var tail = '';
    for (i = 0; i < rest.length && head.length + tail.length + rest[i].length + 6 <= max; i++) tail += '\n' + rest[i];
    return head + '\n...' + tail;
  }
  function withTimeout(p, ms, fallback) { return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(fallback); }, ms); })]); }
  // search_parts with specs: "yes" also reads the top results' own product pages (up to 3, read in parallel and cached).
  // When the query is exactly one result's part number, only that product's page is read.
  // page_specs is set only when the page was read: '' means the description is there but lists nothing; a page that
  // failed, timed out or had no description gets page_specs_error instead, so "couldn't read it" never reads as "has no specs".
  function addSpecs(E, out, query) {
    var rows = (out && out.results || []).slice(0, 3), qk = String(query || '').toLowerCase().replace(/[\s-]+/g, '');
    var exact = qk ? rows.filter(function (r) { return String(r.sku || '').toLowerCase().replace(/[\s-]+/g, '') === qk; }) : [];
    if (exact.length === 1) rows = exact;
    if (!rows.length) return Promise.resolve(out);
    return Promise.all(rows.map(function (r, i) {
      var it = itemBySku(E, r.sku), url = it && it.u ? itemHref(it) : '';
      if (!url || !/^\/[^\/]/.test(url)) return Promise.resolve({ err: 'no product page to read' });
      var max = i === 0 ? SPEC_MAX : 900;
      return withTimeout(getText(url).then(function (h) {
        var t = parseSpecs(h, max);
        if (t === null) { delete pageCache[url]; return { err: 'could not read the product page' }; }
        return { text: t };
      }, function () { delete pageCache[url]; return { err: 'could not read the product page' }; }), SPEC_WAIT, { err: 'page did not load in time' });
    })).then(function (got) {
      rows.forEach(function (r, i) { if (got[i].err) r.page_specs_error = got[i].err; else r.page_specs = got[i].text; });
      out.specs_note = 'Each result\'s page_specs is the Description tab of THAT product\'s own page on our site. Use specs only from the result whose sku or name is the product the customer asked about; never give one product\'s specs for another. State specs only from it, exactly as written. page_specs empty: our product page lists no specs. page_specs_error, or no page_specs at all: we could not read that page right now; say so and point to the product page or a call, and never say the page does not list the spec.';
      return out;
    });
  }

  // General hardware and shop supplies: they fit many kits, so they are not "parts for" a kit and do not count as our selection for it.
  var GENERIC_RE = /\b(screws?|bhcs|fhcs|shcs|bhs|fhs|button ?head|flat ?head|socket ?head|cap ?screws?|set ?screws?|washers?|nuts?|locknuts?|lock ?nuts?|grease|lube|slime|oils?|thread ?lock\w*|adhesive|glue|cement|ball ?studs?|o-?rings?|gaskets?|bearings?|[ce]-?clips?|clips|shims?|tape|zip ?ties?|scissors|wrench\w*|tools?|fuel bottle)\b/i;
  function shortKitName(n) { return String(n || 'this kit').replace(/^(Team Associated|Tekno RC|HB Racing|Mugen Seiki|Serpent|Sparko( RC)?|Kyosho)\s+/i, '').replace(/\b(RC10)(?=[A-Z])/, '').replace(/\s+(Team Kit|Kit|Buggy Kit|Truck Kit)\b.*$/i, '').replace(/\s+1\/\d+.*$/, '').trim() || 'this kit'; }
  function isGeneric(name) { return GENERIC_RE.test(String(name || '')); }
  // Below this many kit-specific parts in stock, our selection for a kit is limited.
  var LIMITED_UNDER = 5;
  function partWords(s) { return String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1; }).map(function (w) { return w.replace(/s$/, ''); }); }
  // What the assistant's tools return. Pure data in, plain objects out, so it is easy to test.
  // Keeps a tuning guide inside a size budget. Topics that match the customer's words come first; the names of the ones left out are
  // listed so the assistant knows the guide covers them and can ask for them on the next question.
  var TOOL_MAX = 8800, GUIDE_STOP = { car: 1, buggy: 1, truggy: 1, truck: 1, kit: 1, what: 1, how: 1, the: 1, and: 1, for: 1, with: 1, doe: 1, should: 1, can: 1, you: 1, your: 1, more: 1, les: 1, get: 1, set: 1, setup: 1, need: 1, want: 1, have: 1, that: 1, thi: 1, are: 1, too: 1, much: 1, when: 1 };
  var DRIVER_ASK = /\b(drivers?|team|pro|pros|sheets?|carpet|dirt|clay|turf|astro|topsoil|indoor|outdoor|ran|runs?|running|winning|won|raced?)\b/i;
  var DRIVER_STOP = { run: 1, ran: 1, running: 1, driver: 1, team: 1, pro: 1, sheet: 1, use: 1, using: 1, track: 1, race: 1, racing: 1, oil: 1, shock: 1, diff: 1, spring: 1, tire: 1, front: 1, rear: 1, low: 1, high: 1, medium: 1, large: 1 };
  function pickDrivers(list, ask, max) {
    var qw = partWords(ask).filter(function (w) { return w.length > 2 && !GUIDE_STOP[w]; });
    var scored = (list || []).map(function (x, i) {
      var who = partWords(x.driver + ' ' + x.event + ' ' + x.track), where = partWords(x.conditions), sc = 0;
      qw.forEach(function (w) { if (DRIVER_STOP[w]) return; if (where.indexOf(w) >= 0) sc += 3; else if (who.indexOf(w) >= 0) sc += 5; });
      return { x: x, i: i, sc: sc };
    });
    var hits = scored.filter(function (r) { return r.sc > 0; }).sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    if (!hits.length && DRIVER_ASK.test(String(ask || '')) && /\b(drivers?|team|pro|pros)\b/i.test(String(ask || ''))) hits = scored;
    return hits.slice(0, max).map(function (r) { return r.x; });
  }
  function fitGuide(tg, ask, budget) {
    var keys = Object.keys(tg.topics || {}), size = function (o) { return JSON.stringify(o).length; };
    if (size(tg) <= budget) return tg;
    var qw = partWords(ask).filter(function (w) { return w.length > 2 && !GUIDE_STOP[w]; });
    var scored = keys.map(function (k, i) {
      var kw = partWords(k.replace(/_/g, ' ')), text = String(tg.topics[k]).toLowerCase(), sc = 0;
      qw.forEach(function (w) { if (kw.indexOf(w) >= 0) sc += 4; else if (text.indexOf(w) >= 0) sc += 1; });
      return { k: k, i: i, sc: sc };
    }).sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    var out = { source: tg.source, topics: {}, more_topics: [] };
    if (tg.caution) out.caution = tg.caution;
    var room = budget - size(out) - keys.join('", "').length - 220;
    scored.forEach(function (x) {
      var cost = x.k.length + String(tg.topics[x.k]).length + 8;
      if (cost <= room) { out.topics[x.k] = tg.topics[x.k]; room -= cost; } else out.more_topics.push(x.k);
    });
    if (out.more_topics.length) out.more_note = 'The guide also covers the topics in more_topics. They were left out for length: say the guide covers them and ask which the customer wants, then call kit_docs again.';
    else delete out.more_topics;
    return out;
  }

  // ---------------- oils: one common scale across brands ----------------
  // CST is the common scale. CPS (Flash Point) and Mugen's # are the same number as CST for RC silicone oil.
  // WT is not a standard: every brand has its own chart, so a WT number only means something with its brand.
  // Team Associated: its own chart (the CST is printed on its bottles). XTR: the chart published for XTR oils by RSRC, XTR's maker.
  // Both read 11/29/2026. Pairs are [WT, CST].
  var WT_SCALES = {
    associated: { name: 'Team Associated', t: [[10, 100], [15, 150], [20, 200], [22.5, 238], [25, 275], [27.5, 313], [30, 350], [32.5, 388], [35, 425], [37.5, 463], [40, 500], [42.5, 538], [45, 575], [47.5, 613], [50, 650], [55, 725], [60, 800], [70, 900], [80, 1000]] },
    xtr: { name: 'XTR', t: [[10, 100], [15, 150], [20, 200], [22.5, 250], [25, 275], [27.5, 300], [30, 350], [32.5, 375], [35, 400], [37.5, 450], [40, 500], [42.5, 525], [45, 550], [47.5, 600], [50, 650], [55, 700], [57.5, 750], [60, 800], [62.5, 850], [65, 900], [70, 950], [75, 1000]] }
  };
  // Straight-line reading between two chart rows. from/to are the column numbers (0 = WT, 1 = CST).
  function chartRead(t, x, from, to) {
    if (x <= t[0][from]) return t[0][to] * x / t[0][from];
    for (var i = 1; i < t.length; i++) if (x <= t[i][from]) return t[i - 1][to] + (t[i][to] - t[i - 1][to]) * (x - t[i - 1][from]) / (t[i][from] - t[i - 1][from]);
    return null;
  }
  function wtToCst(scale, wt) { var v = chartRead((WT_SCALES[scale] || WT_SCALES.associated).t, wt, 0, 1); return v == null ? null : Math.round(v); }
  function cstToWt(scale, cst) { var v = chartRead((WT_SCALES[scale] || WT_SCALES.associated).t, cst, 1, 0); return v == null ? null : Math.round(v * 2) / 2; }
  // The store's order for oils: best sellers first. Mugen oils are being sold off, so they come last.
  var OIL_BRANDS = [/^pt\b|pt racing/i, /flash ?point/i, /^xtr\b/i, /mugen/i];
  function oilRank(brand) { for (var i = 0; i < OIL_BRANDS.length; i++) if (OIL_BRANDS[i].test(brand)) return i; return OIL_BRANDS.length; }
  function commas(v) { return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  // What a catalog item is as an oil: shock or diff, its rating exactly as the bottle says it, and that rating in CST.
  function oilInfo(E, it) {
    if (!E || !it || !E.cats) return null;
    var cats = (it.k || []).map(function (i) { return E.cats[i]; });
    var kind = cats.indexOf('Shock Oil') >= 0 ? 'shock' : cats.indexOf('Differential Oils') >= 0 ? 'diff' : null;
    if (!kind) return null;
    var n = String(it.n || ''), brand = (E.brands && E.brands[it.b]) || '', m, o = { kind: kind, brand: brand, rank: oilRank(brand) };
    if ((m = n.match(/(\d+(?:\.\d+)?)\s*WT\b/i))) {
      o.scale = /xtr/i.test(brand) ? 'xtr' : 'associated'; o.wt = +m[1]; o.cst = wtToCst(o.scale, o.wt);
      o.rating = m[1] + ' WT (' + WT_SCALES[o.scale].name + ' scale, about ' + o.cst + ' CST)';
    } else if ((m = n.match(/([\d,]+)\s*(CST|CPS)\b/i))) { o.cst = +m[1].replace(/,/g, ''); o.rating = commas(o.cst) + ' ' + (/cps/i.test(m[2]) ? 'CPS' : 'CST'); }
    else if ((m = n.match(/#\s*([\d,]+)/))) { o.cst = +m[1].replace(/,/g, ''); o.rating = '#' + commas(o.cst); }
    else if ((m = n.match(/\b(\d+(?:\.\d+)?)K\b/))) { o.cst = Math.round(+m[1] * 1000); o.rating = m[1] + 'K (' + commas(o.cst) + ' CST)'; }
    else return null;
    if (!(o.cst > 0)) return null;
    // Bottle size: from the product name when it is printed there (PT shock oil, all XTR), otherwise the sizes Pete gave on 11/29/2026:
    // PT diff oil 2 oz, Flash Point 75 ml, Mugen 50 ml (shock and diff alike).
    var ml = n.match(/(\d+(?:\.\d+)?)\s*ml\b/i), oz = n.match(/(\d+(?:\.\d+)?)\s*oz\b/i);
    if (ml) o.ml = +ml[1];
    else if (oz) { o.oz = +oz[1]; o.ml = Math.round(o.oz * 29.57); }
    else if (o.rank === 0 && kind === 'diff') { o.oz = 2; o.ml = 59; }
    else if (o.rank === 1) o.ml = 75;
    else if (o.rank === 3) o.ml = 50;
    if (o.ml) o.size = o.oz ? o.oz + ' oz (' + o.ml + ' ml)' : o.ml + ' ml (' + (Math.round(o.ml / 29.57 * 10) / 10) + ' oz)';
    return o;
  }
  // "30wt", "32.5 WT", "350cst", "#450", "7k", "7000" -> CST. A bare number up to 100 on a shock oil is a WT.
  function parseVisc(s, kind, scale) {
    s = String(s == null ? '' : s).toLowerCase().replace(/,/g, '');
    var m = s.match(/(\d+(?:\.\d+)?)\s*(k\b|wt\b|w\b|weight|cst|cps|cs\b)?/);
    if (!m) return null;
    var v = +m[1], u = m[2] || '';
    if (!(v > 0)) return null;
    if (u === 'k') return { cst: Math.round(v * 1000) };
    if (/^w/.test(u) || (!u && kind === 'shock' && v <= 100 && s.indexOf('#') < 0)) {
      var sc = WT_SCALES[scale] ? scale : 'associated', c = wtToCst(sc, v);
      return c == null ? null : { cst: c, wt: v, scale: sc };
    }
    return { cst: Math.round(v) };
  }
  // The oils we stock that match a viscosity or a range, across every brand and scale, in the store's brand order.
  function oilFinder(E, input) {
    input = input || {};
    var kind = /diff/i.test(String(input.kind || '')) ? 'diff' : 'shock';
    var sc = /xtr/i.test(String(input.scale || '')) ? 'xtr' : 'associated';
    var a = parseVisc(input.from, kind, sc), b = input.to ? parseVisc(input.to, kind, sc) : null;
    if (!a) return { error: 'no viscosity given', advice: 'Pass "from" as a number with its unit, like "30wt", "350cst", "#450" or "7000". WT charts stop at 80 WT (Team Associated) and 75 WT (XTR).' };
    var lo = Math.min(a.cst, b ? b.cst : a.cst), hi = Math.max(a.cst, b ? b.cst : a.cst), single = lo === hi;
    var tol = single ? (kind === 'diff' ? 0.10 : 0.07) : 0.01;
    var all = [];
    E.items.forEach(function (it) { var o = oilInfo(E, it); if (o && o.kind === kind && it.q > 0) all.push({ it: it, o: o }); });
    var mid = (lo + hi) / 2;
    var inRange = all.filter(function (x) { return x.o.cst >= lo * (1 - tol) && x.o.cst <= hi * (1 + tol); });
    var none = !inRange.length, pool = inRange;
    if (none) {
      // Nothing inside: the three closest thinner ones and the three closest thicker ones.
      var near = function (side) { return all.filter(function (x) { return side < 0 ? x.o.cst < lo : x.o.cst > hi; }).sort(function (x, y) { return Math.abs(x.o.cst - mid) - Math.abs(y.o.cst - mid); }).slice(0, 3); };
      pool = near(-1).concat(near(1));
    }
    pool.sort(function (x, y) { return x.o.rank - y.o.rank || (single || none ? Math.abs(x.o.cst - mid) - Math.abs(y.o.cst - mid) : x.o.cst - y.o.cst); });
    var perBrand = {}, rows = [];
    pool.forEach(function (x) { perBrand[x.o.rank] = (perBrand[x.o.rank] || 0) + 1; if (perBrand[x.o.rank] <= 4 && rows.length < 10) rows.push(x); });
    // What to put on screen first: from the two best-ranked brands that have a match, the low and high end of the range (or the closest one).
    var show = [], seen = {};
    rows.forEach(function (x) { (seen[x.o.rank] = seen[x.o.rank] || []).push(x); });
    Object.keys(seen).sort(function (p, q) { return p - q; }).slice(0, 2).forEach(function (r) {
      var g = seen[r];
      if (single || none || g.length === 1) show.push(g[0].it.s);
      else { var byC = g.slice().sort(function (x, y) { return x.o.cst - y.o.cst; }); show.push(byC[0].it.s, byC[byC.length - 1].it.s); }
    });
    var said = function (p) { return p.wt != null ? p.wt + ' WT' : commas(p.cst) + ' CST'; };
    var out = {
      kind: kind + ' oil',
      asked: (b && !single ? said(a) + ' to ' + said(b) : said(a)) + (a.wt != null ? ' on the ' + WT_SCALES[a.scale].name + ' scale, which is ' + (single ? commas(lo) : commas(lo) + ' to ' + commas(hi)) + ' CST' : ''),
      oils: rows.map(function (x) {
        var r = compact(x.it); r.brand = x.o.brand; r.rating = x.o.rating; r.cst = x.o.cst;
        if (x.o.size) { r.size = x.o.size; r.per_oz = '$' + ((r.sale_price || r.price) / (x.o.ml / 29.57)).toFixed(2) + ' per oz'; }
        if (kind === 'shock' && x.o.scale !== 'associated') { var w = cstToWt('associated', x.o.cst); if (w != null) r.same_as = 'about ' + w + ' WT on the Team Associated scale'; }
        if (none || single) r.versus_asked = x.o.cst === mid ? 'exact' : (x.o.cst < mid ? 'thinner' : 'thicker') + ' than asked';
        return r;
      }),
      show_first: show,
      how_to_answer: 'These are in stock and already in the store\'s preferred brand order: keep that order. Put show_first in [[show:]]. Say each rating exactly as "rating" gives it (add same_as when it helps); never read a weight from a part number. Give each oil\'s bottle size with its price (for example "PT Racing 400 CST, 4 oz, $10.99"). Bottle sizes differ by brand, so when you show two brands say in a few words which is the bigger bottle or the better value per ounce (per_oz), without putting either brand down. CST, CPS and Mugen # are the same number. Always write the unit as CST, all capitals, the way the bottles and our product names print it. WT is different for every brand, so never compare WT numbers across brands yourself.'
    };
    if (none) out.nothing_in_range = 'Nothing in stock is inside the asked range. These are the closest in stock: say so, and say whether each is thinner or thicker.';
    return out;
  }
  function runTool(name, input, E, manuals, extra) {
    input = input || {}; extra = extra || {};
    if (name === 'oil_finder') return oilFinder(E, input);
    if (name === 'search_parts') {
      var q = String(input.query || '').slice(0, 120);
      var res = E.search(q, {}), hits = (res && res.hits) || [], outS = { query: q };
      if (input.vehicle) {
        var vs = findVehicles(E, String(input.vehicle).slice(0, 80));
        if (vs.pick != null) { hits = hits.filter(function (it) { return (it.v || []).indexOf(vs.pick) >= 0; }); outS.vehicle = E.veh[vs.pick]; }
        else outS.vehicle_note = vs.all.length > 1 ? 'More than one vehicle matches: ' + vs.all.slice(0, 6).map(function (i) { return E.veh[i]; }).join('; ') + '. Ask which one.' : 'That vehicle is not in the catalog fitment list, so results are not filtered by vehicle. ' + NO_LIST;
      }
      // Oil searches: the store's brand order first, and every oil carries its true rating so a weight is never read off a part number.
      if (/\b(oils?|fluids?|cst|cps|wt)\b/i.test(q)) {
        var ranked = hits.map(function (it, i) { var oi = oilInfo(E, it); return { it: it, i: i, r: oi ? oi.rank : 99, q: it.q > 0 ? 0 : 1 }; });
        if (ranked.filter(function (x) { return x.r < 99; }).length * 2 >= ranked.length) {
          ranked.sort(function (x, y) { return x.q - y.q || x.r - y.r || x.i - y.i; });
          hits = ranked.map(function (x) { return x.it; });
          outS.oil_note = 'In-stock oils are listed in the store\'s preferred brand order. To match a weight or range across brands, use oil_finder.';
        }
      }
      outS.count = hits.length; outS.results = hits.slice(0, 8).map(function (it) { var c = compact(it), oi = oilInfo(E, it); if (oi) { c.rating = oi.rating; if (oi.size) c.size = oi.size; } return c; });
      return outS;
    }
    if (name === 'store_policy') {
      var t = BY_ID[String(input.topic || '').toLowerCase()], sale = saleInfo();
      var help = faqMatches(extra.faq, String(input.question || '').slice(0, 200), sale);
      if (!t && !help.length) return { error: 'unknown topic', topics: TOPICS.map(function (x) { return x.id; }) };
      var outP = { phone: CFG.phone, phone_hours: CFG.hoursText }, off = closedSoon();
      if (off) { outP.phones_closed = off; outP.phones_now = statusLine().text; }
      if (t) {
        var vars = { open: t.id === 'contact' ? openLine() : '' };
        outP.topic = t.id;
        outP.text = topicText(t).filter(function (p) { return !(p === '{open}' && !vars.open); }).map(function (p) { return fmt(p, vars).replace(/<[^>]+>/g, ''); });
        outP.links = topicLinks(t);
        if (t.note) outP.wording_note = t.note;
      }
      if (help.length) outP.help_page = help;
      var fs48 = freeShipCheck(extra.ask, extra.said);
      if (fs48) outP.is_shipping_free = fs48;
      var sd = saleDetail(sale);
      var codes = ' Monthly coupon codes are paused until the sale ends. Do not offer coupon codes; if the customer asks about one, say the monthly codes are paused until the sale ends. You have no details on any other or later sale. If the customer asks about one, do not repeat its name, do not guess, and do not say there will or will not be one: say you do not have details on other sales.' + GROUP_NOTE;
      if (sale && sd.before) outP.sale_now = (sd.prev ? sd.prev.name + ' (runs through ' + sd.prev.ends + ': ' + sd.prev.offer + '): discounts apply automatically at checkout, no code needed. ' : '') +
        'Next: ' + sale.name + ' (starts ' + sd.starts + ' and runs through ' + sd.ends + ': ' + sd.offer + '). It has not started yet: do not say it is on now.' + codes;
      else if (sale) outP.sale_now = sale.name + (sd.on ? ' (runs through ' + sd.ends + ': ' + sd.offer + ')' : sd.past ? ' (was scheduled through ' + sd.ends + '; do not say it is still running or name a discount)' : ' (you do not have its end date or discount amounts)') + ': discounts apply automatically at checkout, no code needed.' + (sd.on ? ' Always say "most kits and electronics": some are not included, so never drop the word most.' : '') + codes;
      return outP;
    }
    if (name === 'kit_docs') {
      var vd = E && E.veh ? findVehicles(E, input.kit) : { pick: null, all: [] }, kd = extra.kit;
      if (!kd && vd.pick == null && vd.all.length > 1) return { ambiguous: true, matches: vd.all.slice(0, 8).map(function (i) { return E.veh[i]; }), advice: 'Ask the customer which one, then call again.' };
      var fs = kd && extra.setups && extra.setups.kits ? extra.setups.kits[String(kd.sku || '').toUpperCase()] || null : null;
      // The manufacturer's own tuning guide (what each adjustment does). Written for one kit; for the brand's other kits it is passed with a caution about part numbers and starting numbers.
      var tg = null, gd = extra.setups && extra.setups.guides ? extra.setups.guides : null;
      if (kd && gd) {
        var gsku = String(kd.sku || '').toUpperCase(), gname = String(kd.name || '');
        // A guide written for this exact kit always wins; only then a guide for the same family or brand, with a caution.
        Object.keys(gd).forEach(function (id) { var g = gd[id]; if (!tg && g && g.topics && (g.written_for || []).indexOf(gsku) >= 0) tg = { source: g.source, topics: g.topics }; });
        Object.keys(gd).forEach(function (id) {
          var g = gd[id];
          if (tg || !g || !g.topics) return;
          if ((g.like && new RegExp(g.like, 'i').test(gname)) || (g.brand && new RegExp('^' + g.brand + '\\b', 'i').test(gname))) tg = { source: g.source, caution: 'Written for a different ' + (g.brand || 'kit of the same family') + (g.brand ? ' kit.' : '.') + ' What each adjustment does still applies; the part numbers and starting numbers do not. Use factory_setup for this kit\'s numbers.', topics: g.topics };
        });
      }
      if (!kd) return { error: 'no kit page with documents found for that name', advice: 'Give general guidance, say the factory setup sheet in the kit manual is the baseline, and offer the phone.' };
      var res = { vehicle: kd.name, kit: kd.name, kit_sku: kd.sku, kit_page: kd.url, instruction_manual: kd.manual || null,
        setup_sheets: (kd.sheets || []).map(function (x) { return x.title; }),
        factory_setup: fs || undefined,
        tuning_guide: undefined,
        note: fs ? 'factory_setup holds the box-stock numbers from the manufacturer\'s baseline sheet: you may state them, as the factory starting point. Sheets not given here as factory_setup or driver_setups are titles only. Add [[docs]] to show buttons for the manual and setup sheets.'
          : 'These are documents the customer can open. You cannot read the numbers inside them. Add [[docs]] to show buttons for the manual and setup sheets.' };
      // Team driver sheets: always the short list of what we have; the full sheet only when the customer asks about drivers, a surface or a name.
      var dsku = String(kd.sku || '').toUpperCase(), dsame = extra.setups && extra.setups.driver_same_as ? extra.setups.driver_same_as[dsku] : null;
      lastDrivers = [];
      var dl = kd && extra.setups && extra.setups.drivers ? extra.setups.drivers[dsame || dsku] : null;
      if (dl && dl.length) {
        var picked = pickDrivers(dl, extra.ask, 2);
        lastDrivers = picked;
        res.driver_sheets = dl.map(function (x) { return x.driver + ': ' + x.event + ', ' + x.track + ', ' + x.date + ' (' + String(x.conditions || '').split(',').slice(0, 3).join(',') + ')'; });
        // Two full sheets when they fit beside the factory setup; one when they do not.
        if (picked.length > 1 && JSON.stringify(res).length + JSON.stringify(picked).length > TOOL_MAX - 1500) picked = picked.slice(0, 1);
        // An older sheet may predate option parts released since: say so with the numbers.
        var yearNow = extra.year || new Date().getFullYear();
        picked = picked.map(function (x) {
          var y = /(\d{4})/.exec(String(x.date || '')), age = y ? yearNow - Number(y[1]) : 0;
          // Where a sheet came from is our own record, not something to tell the customer: the assistant only learns whether a button exists.
          var c = {}; Object.keys(x).forEach(function (k) { if (k !== 'source') c[k] = x[k]; });
          if (x.source) c.button = /\bis on our kit page/i.test(x.source) ? 'This sheet is on the kit page: add [[docs]] to show its button.' : 'No button exists for this sheet: give the numbers in the answer and do not promise a link.';
          if (age < 2) return c;
          c.age_note = 'This sheet is from ' + y[1] + '. Say the year, and that newer kit versions, option parts and setup sheets may have come out since then, so it is a reference from that date, not a current setup.';
          return c;
        });
        if (picked.length) res.driver_setups = picked;
        res.driver_note = picked.length
          ? 'We have read ' + dl.length + ' team driver setup sheet' + (dl.length > 1 ? 's' : '') + ' for this kit (driver_sheets). driver_setups holds the full numbers of the ' + picked.length + ' that best fit this question: lead with ' + (picked.length > 1 ? 'them' : 'it') + '. The others are not unreadable, they were only left out for length: name them and offer them, never say you cannot read them. You CAN read these: answer the customer\'s question from them directly (clutch, oils, springs, diffs, tires, gearing: whatever they asked). Always give the driver, event, track, date and surface, and say it is one driver\'s setup for that day, a reference to compare with the factory baseline. When two sheets are given, keep them apart and label each. If a setup carries a caution or an age_note, say what it says in plain words before the numbers. For every driver setup, whatever its age, close with one short line: a setup sheet shows the car as it was run on the date listed, and newer kit versions, option parts and setup sheets may be available.'
          : 'driver_sheets lists the team driver setup sheets we have read for this kit. Their numbers come when the customer asks about a driver by name, a surface (carpet, dirt, clay, turf) or team setups: offer them.';
        res.note = (fs ? 'factory_setup holds the box-stock numbers from the manufacturer\'s baseline sheet: you may state them, as the factory starting point. ' : '') + (picked.length ? 'driver_setups holds team driver sheets you may also state, labeled as above. ' : 'Team driver sheet numbers are not in this result. ') + 'Add [[docs]] to show buttons for the manual and setup sheets.';
      }
      // A long guide is cut to the topics that fit the customer's question, so the answer stays inside the size limit.
      if (tg) res.tuning_guide = fitGuide(tg, extra.ask, TOOL_MAX - 200 - JSON.stringify(res).length);
      return res;
    }
    if (name === 'kit_parts') {
      var kits = manuals && manuals.kits ? manuals.kits : {}, k = keyOf(input.kit), found = null;
      Object.keys(kits).forEach(function (id) {
        if (found) return;
        var all = (kits[id].aliases || []).concat([kits[id].name || '', id]);
        for (var i = 0; i < all.length; i++) { var a = keyOf(all[i]); if (a.length >= 4 && (k === a || k.indexOf(a) >= 0)) { found = kits[id]; return; } }
      });
      var vf = E && E.veh ? findVehicles(E, input.kit) : { pick: null, all: [] }, kp = extra.kit || null;
      if (!found && !kp && vf.pick == null) {
        if (vf.all.length > 1) return { ambiguous: true, matches: vf.all.slice(0, 8).map(function (i) { return E.veh[i]; }), advice: 'More than one vehicle matches. Ask the customer which one (for example the version number), then call again.' };
        return { error: 'no manual or catalog fitment list for that name', known_kits: Object.keys(kits).map(function (id) { return kits[id].name; }), no_parts_list: true, advice: NO_LIST };
      }
      var want = partWords(input.part);
      var hasWords = function (hay) { return !want.length || want.every(function (w) { return hay.indexOf(w) >= 0; }); };
      var rows = [], seen = {};
      // 0) the kit's own page: its Replacement Parts list (from the manual) and its Option Parts list
      if (kp) [['replacement', 'manual', 'Replacement Parts'], ['option', 'option', 'Option Parts']].forEach(function (g) {
        (kp[g[0]] || []).forEach(function (p) {
          var it = E ? itemBySku(E, p.s) : null, nm = it ? it.n : p.n;
          if (seen[p.s.toUpperCase()] || !hasWords((nm + ' ' + p.n).toLowerCase())) return;
          seen[p.s.toUpperCase()] = 1;
          var o = { sku: p.s, name: nm, section: g[2], fit: g[1], in_catalog: !!it };
          if (it) { o.price = it.p; o.in_stock = it.q > 0; if (it.o && it.x > 0 && it.x < it.p) o.sale_price = it.x; } else o.in_stock = !!p.q;
          rows.push(o);
        });
      });
      // 1) the manufacturer's own parts list (manuals loaded by hand)
      if (found) found.parts.forEach(function (p) {
        if (seen[p.s.toUpperCase()]) return;
        if (!hasWords((p.n + ' ' + p.g).toLowerCase())) return;
        seen[p.s.toUpperCase()] = 1;
        var it = E ? itemBySku(E, p.s) : null, o = { sku: p.s, name: p.n, section: p.g, fit: 'manual', in_catalog: !!it };
        if (p.o) o.other_model = true;
        if (it) { o.price = it.p; o.in_stock = it.q > 0; if (it.o && it.x > 0 && it.x < it.p) o.sale_price = it.x; }
        rows.push(o);
      });
      // 2) parts our catalog is tagged as fitting this vehicle (covers every vehicle we carry parts for, and option parts a manual does not list)
      if (vf.pick != null && E && E.items) E.items.forEach(function (it) {
        if (!(it.v && it.v.indexOf(vf.pick) >= 0) || seen[String(it.s).toUpperCase()]) return;
        if (!hasWords(String(it.n).toLowerCase())) return;
        var o = { sku: it.s, name: it.n, fit: 'catalog_tag', in_catalog: true, price: it.p, in_stock: it.q > 0 };
        if (it.o && it.x > 0 && it.x < it.p) o.sale_price = it.x;
        rows.push(o);
      });
      // General hardware and supplies fit many kits: they only come back when the part words ask for them ("screws", "bearings").
      var hidden = 0;
      rows.forEach(function (o) { if (isGeneric(o.name)) o.generic = true; });
      if (!want.length) rows = rows.filter(function (o) { if (o.generic) { hidden++; return false; } return true; });
      // How much we stock for this kit, counted over its whole list (not just the part words asked about)
      var cov = {}, covAdd = function (sku, nm, inCat, inStock, otherModel) { sku = String(sku).toUpperCase(); if (cov[sku] || otherModel || !inCat || !inStock || isGeneric(nm)) return; cov[sku] = 1; };
      if (kp) ['replacement', 'option'].forEach(function (g) { (kp[g] || []).forEach(function (p) { var it = E ? itemBySku(E, p.s) : null; covAdd(p.s, it ? it.n : p.n, !!it, it ? it.q > 0 : false); }); });
      if (found) found.parts.forEach(function (p) { var it = E ? itemBySku(E, p.s) : null; covAdd(p.s, p.n, !!it, it ? it.q > 0 : false, p.o); });
      if (vf.pick != null && E && E.items) E.items.forEach(function (it) { if (it.v && it.v.indexOf(vf.pick) >= 0) covAdd(it.s, it.n, true, it.q > 0); });
      var specific = Object.keys(cov).length;
      var rank = function (o) { return (o.in_catalog ? 0 : 10) + (o.other_model ? 5 : 0) + (o.generic ? 3 : 0) + (o.fit === 'manual' ? 0 : o.fit === 'option' ? 1 : 2); };
      rows.sort(function (a, b) { return rank(a) - rank(b); });
      var out = {
        vehicle: kp ? kp.name : vf.pick != null ? E.veh[vf.pick] : found.name,
        manual_on_file: !!(found || (kp && kp.replacement.length)),
        kit_specific_in_stock: specific,
        limited_selection: specific < LIMITED_UNDER ? { note: 'Our parts selection for this kit is very limited: ' + (specific ? 'only ' + specific + ' kit-specific part' + (specific === 1 ? '' : 's') : 'no kit-specific parts') + ' in stock.', answer_first: 'Honestly, our parts selection for the ' + shortKitName(kp ? kp.name : vf.pick != null ? E.veh[vf.pick] : found.name) + ' is very limited right now, but we do plan to stock more in the near future.' } : undefined,
        matched: rows.length, parts: rows.slice(0, 14),
        fit_key: 'manual = in this kit’s own replacement parts list; option = listed as an option part for this kit; catalog_tag = our catalog lists it for this vehicle'
      };
      if (kp) out.docs = { kit_page: kp.url, instruction_manual: !!kp.manual, setup_sheets: (kp.sheets || []).length };
      if (found) { out.kit_sku = found.kitSku; out.source = found.source; }
      if (vf.pick != null && vf.all.length > 1) out.other_matches = vf.all.slice(1, 6).map(function (i) { return E.veh[i]; });
      if (rows.length > 14) out.note = rows.length + ' parts matched; showing the first 14. Narrow with the part words.';
      if (hidden) out.generic_hidden = hidden + ' general hardware or supply items (screws, grease, washers and the like) fit this kit too; they are left out because they fit many kits. Pass part words such as "screws" to see them.';
      if (!rows.length && hidden && !want.length) return out;
      if (!rows.length) { var secs = {}; if (found) found.parts.forEach(function (p) { secs[p.g] = 1; }); out.sections = Object.keys(secs); out.note = 'Nothing matched those words.' + (found ? ' Try a section name.' : ' Try search_parts.'); }
      return out;
    }
    return { error: 'unknown tool' };
  }
  function runToolAsync(name, input) {
    return Promise.all([engineReady(), name === 'kit_parts' ? loadManuals() : Promise.resolve(null)]).then(function (a) {
      var E = a[0];
      if (!E && name !== 'store_policy') return { error: 'catalog is not ready yet' };
      var pre = Promise.resolve({});
      if ((name === 'kit_parts' || name === 'kit_docs') && E) pre = Promise.all([loadKitPage(E, findVehicles(E, String(input && input.kit || '')).pick, String(input && input.kit || '')), name === 'kit_docs' ? loadSetups() : Promise.resolve(null)]).then(function (r) { if (r[0]) lastKit = r[0]; return { kit: r[0], setups: r[1] }; });
      else if (name === 'store_policy') pre = loadFaq().then(function (f) { return { faq: f }; });
      var run = function (extra) { extra = extra || {}; extra.ask = lastAsk; extra.said = aiMsgs.filter(function (m) { return m.role === 'user' && typeof m.content === 'string'; }).map(function (m) { return m.content; }).join(' '); try { return runTool(name, input, E, a[1], extra); } catch (e) { return { error: 'tool failed' }; } };
      var wantSpecs = name === 'search_parts' && input && /^(yes|true|1)$/i.test(String(input.specs || ''));
      return pre.then(run, function () { return run({}); }).then(function (out) { return wantSpecs && E && out && !out.error ? addSpecs(E, out, input.query) : out; });
    });
  }

  // The reply is plain text plus marker lines: [[show: SKU, SKU]] [[call]] [[link: key]]
  function parseReply(text) {
    var skus = [], links = [], call = false, docs = false, order = false;
    var body = String(text || '').replace(/\[\[\s*show\s*:\s*([^\]]*)\]\]/gi, function (m, s) { s.split(/[\s,]+/).forEach(function (x) { if (/^[A-Za-z0-9]{4,20}$/.test(x) && skus.indexOf(x.toUpperCase()) < 0) skus.push(x.toUpperCase()); }); return ''; })
      .replace(/\[\[\s*call\s*\]\]/gi, function () { call = true; return ''; })
      .replace(/\[\[\s*docs\s*\]\]/gi, function () { docs = true; return ''; })
      .replace(/\[\[\s*order\s*\]\]/gi, function () { order = true; return ''; })
      .replace(/\[\[\s*link\s*:\s*([a-z]+)\s*\]\]/gi, function (m, k) { k = k.toLowerCase(); if (LINKS[k] && links.indexOf(k) < 0) links.push(k); return ''; })
      .replace(/\[\[[^\]]*\]\]/g, '')
      // Our own history notes must never show to the customer if the assistant repeats them.
      .replace(/^[ \t]*\((Checked with tools|Showed parts):[^\n]*\)[ \t]*$/gim, '').replace(/\n{3,}/g, '\n\n').trim();
    return { body: body, skus: skus.slice(0, 6), links: links.slice(0, 2), call: call, docs: docs, order: order };
  }
  function mdHtml(text) {
    var out = [], list = [];
    var flush = function () { if (list.length) { out.push('<ul class="frcc-ul">' + list.map(function (li) { return '<li>' + fmt(li) + '</li>'; }).join('') + '</ul>'); list = []; } };
    String(text || '').split(/\n/).forEach(function (line) {
      var m = line.match(/^\s*[-•*]\s+(.*)$/);
      if (m) { list.push(m[1]); return; }
      flush();
      if (line.trim()) out.push('<div class="frcc-bubble">' + fmt(line.trim()) + '</div>');
    });
    flush();
    return out.join('');
  }

  function aiPlain(convo) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 25000) : 0;
    return fetch(CFG.aiUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: convo, qid: curQid || undefined, test: owner() || undefined }), signal: ctl ? ctl.signal : undefined, credentials: 'omit' })
      .then(function (r) { clearTimeout(timer); return r.json().then(function (j) { if (!r.ok) { var e = new Error(j && j.error || 'http'); e.status = r.status; throw e; } return j; }); });
  }
  // Word-by-word: the Worker sends each piece of text as it is written, then the whole message. If the browser cannot read a
  // stream, or the stream ends without a whole message, the same question is asked again the plain way.
  var streamOff = false;
  function aiCall(convo, onText) {
    if (streamOff || CFG.stream === false || !onText || typeof TextDecoder !== 'function' || typeof ReadableStream !== 'function') return aiPlain(convo);
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 40000) : 0;
    return fetch(CFG.aiUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: convo, stream: true, qid: curQid || undefined, test: owner() || undefined }), signal: ctl ? ctl.signal : undefined, credentials: 'omit' })
      .then(function (r) {
        if (!/event-stream/i.test(r.headers.get('content-type') || '') || !r.body || !r.body.getReader) {
          clearTimeout(timer);
          return r.json().then(function (j) { if (!r.ok) { var e = new Error(j && j.error || 'http'); e.status = r.status; throw e; } return j; });
        }
        var rd = r.body.getReader(), dec = new TextDecoder(), buf = '', done = null, retry = false;
        var pump = function () {
          return rd.read().then(function (x) {
            if (x.value) buf += dec.decode(x.value, { stream: true });
            var i;
            while ((i = buf.indexOf('\n\n')) >= 0) {
              var line = buf.slice(0, i); buf = buf.slice(i + 2);
              if (line.indexOf('data:') !== 0) continue;
              var o = null; try { o = JSON.parse(line.slice(5)); } catch (e) { }
              if (!o) continue;
              if (typeof o.t === 'string') { try { onText(o.t); } catch (e) { } }
              else if (o.done) done = o.done;
              else if (o.retry) retry = true;
            }
            if (x.done) return;
            return pump();
          });
        };
        return pump().then(function () {
          clearTimeout(timer);
          if (done && !retry) return done;
          streamOff = true; onText(null);
          return aiPlain(convo);
        }, function () { clearTimeout(timer); streamOff = true; onText(null); return aiPlain(convo); });
      });
  }

  function aiAsk(raw, fallbackFn) {
    var typing = showTyping(function () { }, 1 << 30); // stays until the answer is ready
    busy = true;
    aiMsgs.push({ role: 'user', content: raw });
    turnTools = []; lastAsk = String(raw || ''); curQid = newFid().slice(0, 16);
    var convo = aiMsgs.slice(-10).map(function (m) { return { role: m.role, content: m.content }; });
    var done = false;
    var stop = function () { done = true; if (typing.parentNode) typing.parentNode.removeChild(typing); busy = false; };
    // While the answer is being worked out, say what is happening so a longer setup answer does not feel stuck.
    var status = function (t) { try { var el = typing.querySelector('.frcc-status'); if (el) { el.textContent = t; scrollDown(); } } catch (e) { } };
    var toolStatus = function (uses) {
      var u = uses[0] || {}, inp = u.input || {}, cut = function (x) { x = String(x || '').replace(/\s+/g, ' ').trim(); return x.length > 28 ? x.slice(0, 27) + '…' : x; };
      if (u.name === 'kit_docs') return 'Checking the ' + (cut(inp.kit) || 'kit') + ' setup sheet…';
      if (u.name === 'kit_parts') return 'Checking the ' + (cut(inp.kit) || 'kit') + ' parts list…';
      if (u.name === 'search_parts') return (inp.specs === 'yes' ? 'Reading the product page for ' : 'Checking stock for ') + (cut(inp.query) || 'that') + '…';
      if (u.name === 'store_policy') return 'Checking our store policies…';
      if (u.name === 'oil_finder') return 'Matching oils across brands…';
      return 'Working on it…';
    };
    var fail = function (err) {
      if (done) return; stop();
      aiMsgs.pop();
      aiFails++;
      if (aiFails >= 3) { aiDown = true; aiDownAt = Date.now(); }
      track('chat_ai_error', { status: err && err.status || 0 });
      if (err && err.status === 429) addBot(bubbles(['I’m getting a lot of questions right now, so here’s a quicker answer.']), [], null);
      fallbackFn();
    };
    // The answer as it is being written. On the first pass a short line before a lookup is held back (it is not the answer);
    // once lookups are done, or the text is clearly an answer, it shows and grows.
    var live = null, liveText = '', liveRaf = 0;
    var dropLive = function () { liveText = ''; if (live && live.parentNode) live.parentNode.removeChild(live); live = null; };
    var paint = function () {
      liveRaf = 0;
      if (done || !liveText) return;
      var shown = liveText.replace(/\[\[[^\]]*\]\]/g, '').replace(/\[\[[^\]]*$/, '').replace(/\[$/, '').trim();
      if (!shown || (/new[ -]year/i.test(shown) && (saleInfo() || {}).id !== 'newyear')) return; // checked whole in finishAi first
      if (!live) {
        live = document.createElement('div'); live.className = 'frcc-msg frcc-bot frcc-live';
        live.innerHTML = '<span class="frcc-av" aria-hidden="true">' + ICON.chat + '</span><div class="frcc-stack"></div>';
        els.log.insertBefore(live, typing);
        typing.style.display = 'none';
      }
      live.querySelector('.frcc-stack').innerHTML = mdHtml(shown);
    };
    var onText = function (n) {
      return function (t) {
        if (done) return;
        if (t === null) { dropLive(); typing.style.display = ''; return; }
        liveText += t;
        if (n === 0 && liveText.length < 140) return;
        if (!liveRaf) liveRaf = (window.requestAnimationFrame || setTimeout)(paint, 30);
      };
    };
    var stop0 = stop;
    stop = function () { stop0(); dropLive(); };
    (function loop(n) {
      aiCall(convo, onText(n)).then(function (r) {
        if (done) return;
        var content = r.content || [];
        var uses = content.filter(function (b) { return b.type === 'tool_use'; });
        if (r.stop_reason === 'tool_use' && uses.length && n < 4) {
          convo.push({ role: 'assistant', content: content });
          dropLive(); typing.style.display = '';
          status(toolStatus(uses));
          uses.forEach(function (u) { var i = u.input || {}; turnTools.push(u.name + ' ' + String(i.kit || i.query || i.topic || '').slice(0, 40)); });
          Promise.all(uses.map(function (u) { return runToolAsync(u.name, u.input).then(function (out) { return { type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out).slice(0, TOOL_MAX) }; }); }))
            .then(function (results) { convo.push({ role: 'user', content: results }); status('Writing your answer…'); loop(n + 1); }, fail);
          return;
        }
        var text = content.filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('\n').trim();
        if (!text) return fail(new Error('empty'));
        aiFails = 0;
        finishAi(text, stop);
      }, fail);
    })(0);
  }

  function finishAi(text, stop) {
    if (namesEarlySale(text)) {
      stop();
      aiMsgs.push({ role: 'assistant', content: topicText(BY_ID.sale).join(' ').replace(/\*\*/g, '') });
      return showTopic('sale');
    }
    var p = parseReply(text);
    engineReady().then(function (E) {
      var items = [];
      if (E) p.skus.forEach(function (s) { var it = itemBySku(E, s); if (it) items.push(it); });
      stop();
      var html = mdHtml(p.body);
      if (items.length) html += railHtml(items, '', null);
      if (p.docs) html += docsHtml(lastKit, lastDrivers);
      html += linksHtml((p.order ? ['order'] : []).concat(p.links), p.call);
      addBot(html, [], { a: p.body.slice(0, 600), k: p.skus }, false, { fb: 'ai' });
      // Later turns only see the text of earlier answers, so note which lookups backed this one. Without it the model doubts its own earlier, checked answer.
      aiMsgs.push({ role: 'assistant', content: (p.body + (p.skus.length ? '\n(Showed parts: ' + p.skus.join(', ') + ')' : '') + (turnTools.length ? '\n(Checked with tools: ' + turnTools.slice(0, 6).join('; ') + ')' : '')).slice(0, 1500) });
      save();
      track('chat_ai_answer', { parts_shown: items.length });
    });
  }

  // ---------------- asking ----------------
  function isPartOnly(raw) { return PN.test(raw) && norm(raw).trim().split(' ').length <= 2; }
  function ruleAsk(raw, r) {
    r = r || route(raw);
    if (r.kind === 'smalltalk') return showSmall(r.id);
    if (r.kind === 'topic') return showTopic(r.id);
    if (r.kind === 'search') return showSearch(r, raw);
  }
  function ask(text) {
    var raw = String(text || '').trim().slice(0, 200);
    if (!raw || busy) return;
    if (looksLikeCard(raw)) {
      addUser('[hidden]');
      showTyping(function () {
        addBot(bubbles(['Please don’t type card numbers or other private details here. For anything about a payment, call us at {phone}.']) + linksHtml([], true), [], { x: 'card' });
      }, 300);
      return;
    }
    raw = raw.replace(RC_CODE, '(Race Cash code hidden)');
    addUser(raw);
    var r = route(raw);
    // Greetings, short policy questions and bare part numbers have an instant, exact answer: no AI needed (and no cost).
    var quick = r.kind === 'smalltalk' || isPartOnly(raw) || (r.kind === 'topic' && !BY_ID[r.id].soft && norm(raw).trim().split(' ').length <= 9);
    if (!aiReady() || quick) return ruleAsk(raw, r);
    aiAsk(raw, function () { ruleAsk(raw, r); });
  }

  function chipClick(id, label) {
    if (busy) return;
    if (id === 'findpart') {
      clearChips();
      addUser(label || 'Find a part');
      showTyping(function () {
        addBot(bubbles([aiReady() ? 'Tell me the part and the kit it’s for, like “front arms for my MT48 2.0”, or type a part number like “TKR6252”.' : 'Type the part name or number below, like “EB48 2.2 shock tower”, “TKR6252” or “Hobbywing 3652”, and I’ll check stock and price.']), [], { x: 'findpart' });
        if (els.input && !isMobile()) els.input.focus();
      }, 300);
      return;
    }
    var t = BY_ID[id];
    if (!t) return;
    if (aiReady() && (id === 'fitment' || id === 'setup')) {
      clearChips();
      addUser(label || t.chip);
      showTyping(function () {
        addBot(bubbles([id === 'fitment' ? 'What are you driving, and what part do you need? For example “front arms for my MT48 2.0”.' : 'What are you driving, and what are you tuning? For example “shock oil for my B7 on carpet”.']), [], { x: id });
        if (els.input && !isMobile()) els.input.focus();
      }, 300);
      return;
    }
    addUser(label || t.chip);
    showTopic(id);
  }

  function restore() {
    var saved = load();
    if (!saved.length) { welcome(true); return; }
    saved.forEach(function (e) {
      if (e.u != null) addUser(e.u, true);
      else if (e.t) { var t = BY_ID[e.t]; if (t) addBot(topicHtml(t), [], null, true); }
      else if (e.w) welcome(true);
      else if (e.a) addBot(mdHtml(e.a), [], null, true);
      else if (e.s) addBot(bubbles([e.n ? 'I couldn’t find “' + e.s + '”.' : 'Results for “' + e.s + '”:']) + '<div class="frcc-links"><a class="frcc-btn" href="' + esc(resultsHref(e.s)) + '"><span>Search the store for “' + esc(e.s) + '”</span>' + ICON.arrow + '</a></div>', [], null, true);
      else if (e.x === 'card') addBot(bubbles(['Please don’t type card numbers or other private details here. For anything about a payment, call us at {phone}.']), [], null, true);
      else if (e.x === 'findpart') addBot(bubbles(['Type the part name or number below and I’ll check stock and price.']), [], null, true);
      else if (e.x === 'bot') addBot(bubbles(['I’m an automated assistant, not a person. For a real person, call {phone}.']), [], null, true);
    });
    var c = document.createElement('div'); c.innerHTML = chipsHtml(welcomeChips());
    els.log.appendChild(c.firstChild);
    scrollDown();
  }

  function resetChat() {
    if (busy) return;
    history = []; aiMsgs = []; CARD_ITEMS = [];
    try { root.sessionStorage.removeItem(STORE_KEY); root.sessionStorage.removeItem(AI_KEY); } catch (e) { }
    els.log.innerHTML = '';
    welcome(false);
    track('chat_reset', {});
  }

  function renderStatus() {
    if (!els) return;
    var s = statusLine();
    els.status.textContent = s.text;
    els.root.setAttribute('data-open', s.open === true ? 'yes' : s.open === false ? 'no' : '');
  }

  function setOpen(v) {
    if (v === opened && els.panel.dataset.state) return;
    opened = v;
    document.documentElement.classList.toggle('frcc-open', v && isMobile());
    clearTimeout(els.t);
    hideTeaser(true);
    if (v) {
      els.panel.hidden = false; els.scrim.hidden = false;
      els.launch.setAttribute('aria-expanded', 'true');
      if (!started) { started = true; restore(); track('chat_open', {}); }
      renderStatus();
      sizeToViewport();
      requestAnimationFrame(function () { els.panel.dataset.state = 'open'; els.scrim.dataset.state = 'open'; els.launch.dataset.state = 'hidden'; scrollDown(); });
      if (!isMobile()) setTimeout(function () { els.input.focus(); }, 60);
    } else {
      els.panel.dataset.state = 'closed'; els.scrim.dataset.state = 'closed'; els.launch.dataset.state = '';
      els.launch.setAttribute('aria-expanded', 'false');
      els.t = setTimeout(function () { if (!opened) { els.panel.hidden = true; els.scrim.hidden = true; } }, reduceMotion() ? 0 : 220);
      els.launch.focus();
    }
  }

  // Phones: keep the window above the on-screen keyboard.
  function sizeToViewport() {
    if (!els) return;
    var vv = root.visualViewport;
    els.root.style.setProperty('--frcc-h', (vv && isMobile() ? Math.round(vv.height) : root.innerHeight) + 'px');
    if (opened) scrollDown();
  }

  function hideTeaser(mark) {
    if (!els || !els.teaser || els.teaser.hidden) return;
    els.teaser.classList.remove('is-on');
    setTimeout(function () { els.teaser.hidden = true; }, 220);
    if (mark) try { root.sessionStorage.setItem(TEASE_KEY, '1'); } catch (e) { }
  }
  function maybeTeaser() {
    if (CFG.teaser === false) return;
    try { if (root.sessionStorage.getItem(TEASE_KEY)) return; } catch (e) { }
    setTimeout(function () {
      if (opened || !els) return;
      els.teaser.hidden = false;
      requestAnimationFrame(function () { els.teaser.classList.add('is-on'); });
      setTimeout(function () { hideTeaser(true); }, 9000);
    }, 7000);
  }

  function build() {
    var host = document.createElement('div');
    host.className = 'frcc frcc-' + (CFG.side === 'left' ? 'left' : 'right');
    host.style.setProperty('--frcc-bottom', Math.max(0, +CFG.bottom || 0) + 'px');
    host.innerHTML =
      '<div class="frcc-teaser" hidden><button type="button" class="frcc-teaser-go"><span class="frcc-teaser-who"><i aria-hidden="true">' + ICON.chat + '</i>Fierce RC Assistant</span>Not sure what fits? Tell me what you drive and I’ll find the right part.</button><button type="button" class="frcc-teaser-x" aria-label="Dismiss">' + ICON.close + '</button></div>' +
      '<span class="frcc-launchwrap"><button type="button" class="frcc-launch" aria-label="Open chat: find parts and get help" aria-expanded="false" aria-controls="frcc-panel"><span class="frcc-launch-ic" aria-hidden="true">' + ICON.chat + '<i class="frcc-led"></i></span><span class="frcc-launch-tx"><b class="frcc-launch-label">Ask Fierce RC</b><small>Parts, fitment &amp; setup help</small></span></button>' +
      '<button type="button" class="frcc-min" aria-label="Make the chat button smaller" title="Make this smaller"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span>' +
      '<div class="frcc-scrim" hidden></div>' +
      '<section class="frcc-panel" id="frcc-panel" role="dialog" aria-label="Fierce RC Solutions help chat" hidden>' +
        '<header class="frcc-head"><span class="frcc-mark" aria-hidden="true">' + ICON.chat + '</span>' +
        '<div class="frcc-ht"><strong>Ask Fierce RC <i class="frcc-ai">AI</i></strong><span class="frcc-status"><i class="frcc-led" aria-hidden="true"></i><em></em></span></div>' +
        '<button type="button" class="frcc-ib frcc-reset" aria-label="Start a new chat" title="New chat">' + ICON.reset + '</button>' +
        '<button type="button" class="frcc-ib frcc-x" aria-label="Close chat">' + ICON.close + '</button></header>' +
        '<div class="frcc-log" role="log" aria-live="polite" aria-relevant="additions"></div>' +
        '<div class="frcc-toast" hidden role="status"></div>' +
        '<form class="frcc-form" autocomplete="off"><label class="frcc-sr" for="frcc-input">Type a part name or a question</label>' +
        '<div class="frcc-field"><input class="frcc-input" id="frcc-input" type="text" inputmode="text" enterkeyhint="send" maxlength="200" placeholder="Ask about parts, fitment or setup" autocapitalize="off" autocorrect="off" spellcheck="false">' +
        '<button type="submit" class="frcc-send" aria-label="Send" disabled>' + ICON.send + '</button></div></form>' +
        '<p class="frcc-foot">AI assistant. It can make mistakes, so check fit in your kit manual before you buy. Help: <a href="tel:' + esc(String(CFG.phone).replace(/\D/g, '')) + '">' + esc(CFG.phone) + '</a></p>' +
      '</section>';
    document.body.appendChild(host);
    els = {
      root: host, launch: $('.frcc-launch', host), panel: $('.frcc-panel', host), log: $('.frcc-log', host), scrim: $('.frcc-scrim', host),
      form: $('.frcc-form', host), input: $('.frcc-input', host), send: $('.frcc-send', host), close: $('.frcc-x', host), reset: $('.frcc-reset', host),
      status: $('.frcc-status em', host), toast: $('.frcc-toast', host), teaser: $('.frcc-teaser', host)
    };
    renderStatus();
    els.launch.addEventListener('click', function () { setOpen(true); });
    // The small x shrinks the button to just its icon for shoppers who do not want it in the way. The browser remembers.
    var minBtn = $('.frcc-min', els.root);
    try { if (root.localStorage.getItem('frcc-mini') === '1') els.root.setAttribute('data-mini', 'yes'); } catch (e) { }
    if (minBtn) minBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      els.root.setAttribute('data-mini', 'yes');
      try { root.localStorage.setItem('frcc-mini', '1'); } catch (x) { }
      track('chat_minimize', {});
      els.launch.focus();
    });
    els.teaser.addEventListener('click', function (e) {
      if (e.target.closest('.frcc-teaser-x')) { hideTeaser(true); return; }
      setOpen(true);
    });
    els.close.addEventListener('click', function () { setOpen(false); });
    els.scrim.addEventListener('click', function () { setOpen(false); });
    els.reset.addEventListener('click', resetChat);
    els.input.addEventListener('input', function () { els.send.disabled = !els.input.value.trim(); });
    els.form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return; // keep what they typed until the last answer is done
      var v = els.input.value;
      els.input.value = ''; els.send.disabled = true;
      ask(v);
    });
    els.log.addEventListener('submit', function (e) {
      var f = e.target && e.target.closest ? e.target.closest('.frcc-order') : null;
      if (f) { e.preventDefault(); submitOrder(f); return; }
      var fc = e.target && e.target.closest ? e.target.closest('.frcc-fbc') : null;
      if (fc) { e.preventDefault(); sendComment(fc); }
    });
    els.log.addEventListener('click', function (e) {
      var t = e.target;
      var chip = t.closest && t.closest('.frcc-chip, .frcc-tile');
      if (chip && !chip.hasAttribute('data-why')) {
        if (chip.hasAttribute('data-q')) { if (!busy) ask(chip.getAttribute('data-q')); return; }
        chipClick(chip.getAttribute('data-chip'), chip.classList.contains('frcc-tile') ? (chip.querySelector('b') || chip).textContent : chip.textContent); return;
      }
      var ob = t.closest && t.closest('[data-order]');
      if (ob) { showOrderForm(); return; }
      var add = t.closest && t.closest('.frcc-add[data-ix]');
      if (add) { addToCart(CARD_ITEMS[+add.getAttribute('data-ix')], add); return; }
      var fb = t.closest && t.closest('.frcc-fbb');
      if (fb) {
        var box = fb.parentNode, up = fb.getAttribute('data-fb') === 'up';
        if (up) {
          sendFeedback('up', box.getAttribute('data-kind'));
          box.className = 'frcc-fb is-done';
          box.innerHTML = '<span>Thanks, glad that helped.</span>';
        } else {
          box.className = 'frcc-fb is-why';
          box.innerHTML = '<span>Sorry about that. What was wrong?</span><div class="frcc-why">' + FB_REASONS.map(function (r) { return '<button type="button" class="frcc-chip" data-why="' + r[0] + '">' + esc(r[1]) + '</button>'; }).join('') + '</div>';
        }
        showEl(box);
        return;
      }
      var why = t.closest && t.closest('[data-why]');
      if (why) {
        var wbox = why.closest('.frcc-fb');
        var fid = newFid();
        // The note box shows only once the Worker has saved the thumbs down and says it takes notes.
        sendFeedback('down', wbox.getAttribute('data-kind'), why.getAttribute('data-why'), fid, function (canComment) {
          if (!canComment || !wbox.parentNode || wbox.querySelector('.frcc-fbc, .frcc-fbdone')) return;
          wbox.className = 'frcc-fb is-done has-note';
          wbox.querySelector('.frcc-fbhelp').insertAdjacentHTML('beforebegin', commentFormHtml(fid));
        });
        wbox.className = 'frcc-fb is-done';
        wbox.innerHTML = '<span>Thanks. That goes to our team so we can fix it.</span><span class="frcc-fbhelp">A person can help right now:</span>';
        wbox.insertAdjacentHTML('afterend', linksHtml(['contact'], true));
        showEl(wbox.nextElementSibling || wbox);
        return;
      }
      var more = t.closest && t.closest('[data-more]');
      if (more) {
        var hid = more.parentNode.querySelector('.frcc-morerows');
        if (hid) hid.hidden = false;
        more.parentNode.removeChild(more);
        return;
      }
      var tr = t.closest && t.closest('[data-track]');
      if (tr) track(tr.getAttribute('data-track'), { item_id: tr.getAttribute('data-sku') || undefined });
    });
    els.panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    root.addEventListener('resize', sizeToViewport);
    if (root.visualViewport) root.visualViewport.addEventListener('resize', sizeToViewport);
    setInterval(function () { if (opened) renderStatus(); }, 60000);
    maybeTeaser();
  }

  function init(opts) {
    if (els || typeof document === 'undefined') return api;
    CFG = Object.assign({}, DEFAULTS, root.FRCCHAT_CONFIG || {}, opts || {});
    if (CFG.hideOn && CFG.hideOn.test(String(root.location && root.location.pathname || ''))) return api;
    var go = function () { if (!els) build(); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
    return api;
  }

  var api = {
    init: init,
    open: function () { if (els) setOpen(true); },
    close: function () { if (els) setOpen(false); },
    ask: function (t) { if (els) { if (!opened) setOpen(true); ask(t); } },
    // for tests
    route: route, topics: TOPICS, cleanQuery: cleanQuery, topicScores: topicScores, phonesOpen: phonesOpen, openLine: openLine,
    fmt: fmt, norm: norm, looksLikeCard: looksLikeCard, redact: redact, money: money, MANUAL_LINE: MANUAL_LINE,
    statusLine: statusLine, closedSoon: closedSoon, parseReply: parseReply, mdHtml: mdHtml, runTool: runTool, commentFormHtml: commentFormHtml, oilInfo: oilInfo, oilFinder: oilFinder, parseVisc: parseVisc, wtToCst: wtToCst, cstToWt: cstToWt, WT_SCALES: WT_SCALES,
    RC_CODE: RC_CODE, freeShipCheck: freeShipCheck, saleDetail: saleDetail, namesEarlySale: namesEarlySale, parseKitPage: parseKitPage, parseSpecs: parseSpecs, runToolAsync: runToolAsync, docsHtml: docsHtml, orderResultHtml: orderResultHtml, trackUrl: trackUrl, parseFaq: parseFaq, faqMatches: faqMatches, findKitItem: findKitItem, findVehicles: findVehicles, fitGuide: fitGuide, pickDrivers: pickDrivers, sheetFor: sheetFor, saleInfo: saleInfo, topicText: topicText,
    _set: function (o) { var c = {}, k; for (k in CFG) c[k] = CFG[k]; for (k in o) c[k] = o[k]; CFG = c; }
  };

  if (typeof document !== 'undefined' && !root.FRCCHAT_MANUAL) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
    else init();
  }
  return api;
});
