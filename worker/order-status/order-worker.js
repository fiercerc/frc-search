// Fierce RC order status feed. One job: given an order number AND the email on that order, say where the order is.
// - Asks Shift4Shop's own order records (the same REST API the hub uses). It never writes anything.
// - It has no public address. Only the chat Worker can call it (service binding), and the chat Worker rate-limits callers.
// - It returns the status, the ship date(s), the shipping method and the tracking number(s). Never a name, address, phone,
//   item prices, totals or payment details.
// - A wrong order number and a wrong email get the same answer, so it cannot be used to find out which orders exist.
// Keys: S4S_PRIVATE_KEY and S4S_TOKEN are secrets (added with file 2). S4S_SECURE_URL is the store address.

const API = 'https://apirest.3dcart.com/3dCartWebAPI/v2';
const STATUS = { 1: 'new', 2: 'processing', 3: 'partial', 4: 'shipped', 5: 'cancelled' };
const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const NOT_FOUND = { found: false };

export const orderDigits = (v) => { const m = String(v == null ? '' : v).match(/(\d{3,9})\D*$/); return m ? String(parseInt(m[1], 10)) : ''; };
export const cleanEmail = (v) => { const e = String(v == null ? '' : v).trim().toLowerCase(); return e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ''; };
const day = (v) => {
  const s = String(v == null ? '' : v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
  return '';
};
const text = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

// Everything the customer may see about one order.
export function publicOrder(o) {
  const ships = Array.isArray(o.ShipmentList) ? o.ShipmentList : [];
  const shipments = ships.map((s) => ({ method: text(s.ShipmentMethodName, 80), tracking: String(s.ShipmentTrackingCode == null ? '' : s.ShipmentTrackingCode).replace(/\s+/g, '').slice(0, 40), shipped: day(s.ShipmentShippedDate) }))
    .filter((s) => s.tracking || s.shipped);
  const method = text((ships[0] && ships[0].ShipmentMethodName) || o.ShippingMethod, 80);
  return {
    found: true,
    order: text(o.InvoiceNumberPrefix, 12) + String(o.InvoiceNumber),
    placed: day(o.OrderDate),
    status: STATUS[Number(o.OrderStatusID)] || 'other',
    method,
    pickup: /pick\s*-?\s*up/i.test(method),
    shipments
  };
}

export function emailsOf(o) {
  const out = [];
  const add = (v) => { const e = String(v == null ? '' : v).trim().toLowerCase(); if (e && out.indexOf(e) < 0) out.push(e); };
  add(o.BillingEmail);
  (Array.isArray(o.ShipmentList) ? o.ShipmentList : []).forEach((s) => add(s.ShipmentEmail));
  return out;
}

export default {
  async fetch(req, env) {
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
    if (!env.S4S_PRIVATE_KEY || !env.S4S_TOKEN || !env.S4S_SECURE_URL) return json({ error: 'not configured' }, 503);
    let b;
    try { b = await req.json(); } catch (e) { return json({ error: 'bad request' }, 400); }
    const num = orderDigits(b && b.order), email = cleanEmail(b && b.email);
    if (!num || !email) return json(NOT_FOUND);
    let r;
    try {
      // Only the order number goes in the address. The email is compared here, never sent in a link.
      r = await fetch(API + '/Orders?invoicenumber=' + encodeURIComponent(num) + '&limit=10', {
        headers: { SecureURL: env.S4S_SECURE_URL, PrivateKey: env.S4S_PRIVATE_KEY, Token: env.S4S_TOKEN, Accept: 'application/json' }
      });
    } catch (e) { return json({ error: 'store' }, 502); }
    if (r.status === 404) return json(NOT_FOUND); // Shift4Shop answers 404 when nothing matches
    if (!r.ok) { console.log('s4s_error ' + r.status); return json({ error: 'store', status: r.status }, 502); }
    let list;
    try { const d = await r.json(); list = Array.isArray(d) ? d : (d && Array.isArray(d.Data) ? d.Data : (d && typeof d === 'object' ? [d] : [])); } catch (e) { return json({ error: 'store' }, 502); }
    const hit = list.find((o) => o && String(parseInt(o.InvoiceNumber, 10)) === num && emailsOf(o).indexOf(email) >= 0);
    return json(hit ? publicOrder(hit) : NOT_FOUND);
  }
};
