Fierce RC order lookup feed (frc-order-status)

What it does
  The chat's "Look up my order" form sends an order number and the email on the order.
  This feed asks Shift4Shop for that order and answers with: status, ship date, shipping method, tracking number.
  It never returns a name, address, phone, prices or payment details, and it never changes anything in the store.
  A wrong number and a wrong email get the same "not found" answer.
  It has no public web address. Only the chat (frc-chat) can call it.

Files
  1-put-order-lookup-online.cmd   puts the feed online (run this first)
  2-add-shift4shop-keys.cmd       saves the two Shift4Shop API keys (private key, then token)
  order-worker.js, wrangler.jsonc the feed itself

The hub is not changed by any of this.
