# Fierce RC chat assistant

An "Ask us" chat on the store with two modes that share one window:

- **Free mode (works today, $0).** Part lookups from the live product list, plus verified answers for shipping, returns, warranty, coupons, payment, tracking, contact and more. Product results are a swipeable carousel with an **Add to cart** button on each part.
- **AI mode (optional, pay per use).** Typed questions go to Claude, which can search the catalog, read the **kit manual parts lists and your catalog's fitment tags**, and quote the approved policy text. It understands things like "front arms for my MT48 2.0" or "I crashed my truggy, what do I need?". If the AI is off, busy or erroring, the chat quietly falls back to free mode, so it never goes dead.

## What changed on 11/27 (version 3)

- **Look:** rebuilt to match the new store theme. Colors and fonts come from the theme's own variables, so the chat follows Everyday, Black Friday, Cyber Monday and Holiday by itself. No fonts are downloaded.
- **Parts display:** a short stacked list with "Show more". Nothing slides sideways.
- **Fitment:** `kit_parts` now reads the kit's own product page (the Replacement Parts and Option Parts tabs), so every kit with those tabs is covered without loading manuals by hand. The three hand-loaded Tekno manuals and the catalog's vehicle tags stay as back-ups.
- **Setup questions:** new `kit_docs` tool finds the kit's instruction manual and setup sheets (from the kit page) and the answer shows buttons to open them. The AI cannot read the numbers inside the PDFs yet.
- **Policies:** the built-in answers were rewritten to the Help & FAQ page wording (11/27), with new topics for pre-orders, price match, drop ship and sold-out-during-a-sale. With the AI on, `store_policy` also reads the live Help & FAQ page, so answers follow that page when it changes.
- **Sales:** when the theme is in a sale skin (Black Friday, Cyber Monday, Holiday) the chat says the sale applies at checkout and that monthly coupon codes are paused. It does not offer codes.
- **Disclaimer:** always visible under the message box: "AI assistant. It can make mistakes, so check fit in your kit manual before you buy."
- **Feedback:** thumbs up/down under every answer. Thumbs down asks for a reason. With the Worker on, the question, the answer and the reason are saved (D1 table `chat_feedback` when a database is bound to the Worker as `DB`, otherwise KV, and always the Worker log). No IP address is kept.
- **Model choice:** `MODEL` is the everyday model. Optional `MODEL_SMART` is used only for setup, tuning and fitment questions.
- **Site speed:** the loader waits until the page has finished loading and the browser is idle. Download is about 36 KB compressed (script 31 KB, styles 5 KB). The manuals file loads only when the AI first needs it.
- **Not built yet:** looking up a customer's own order (needs a small read-only feed from the hub), reading setup sheet numbers, coupon nudges by cart total.

## Files

| File | What it is |
|---|---|
| `site/frc-chat.js` | The chat window, the free answers, and the AI tool loop |
| `site/frc-chat.css` | Look and feel (light and dark, phone sheet, desktop panel) |
| `site/fonts/` | Inter, hosted with the chat so no outside font service is used |
| `site/manuals.json` | The manual brain, built from `data/manuals/*.txt` |
| `data/manuals/*.txt` | One text file per kit: its parts list from the manufacturer manual |
| `scripts/build-manuals.js` | `node scripts/build-manuals.js` rebuilds `manuals.json` |
| `worker/chat-worker.js` | The AI connection (runs on Cloudflare). Holds the key and the assistant's instructions |
| `chat-snippet.html` | The small loader pasted into the Shift4Shop Global Footer |
| `test/chat.test.js`, `test/worker.test.mjs` | `node test/chat.test.js` and `node test/worker.test.mjs` |

Everything in `site/` is published by the existing workflow on every push and every 4 hours.

## Costs

- Free mode: $0.
- AI mode: Claude Haiku 5.5 is $0.10 per million input tokens and $0.50 per million output tokens (prompts under 100,000 tokens). A typical question is a few thousand tokens, so about **0.1 to 0.3 cents per question, roughly 1 cent per conversation**, about $5 to $15 per 1,000 conversations.
- This is billed by Anthropic's API (console.anthropic.com), **separate from a Claude subscription** (including the $100 plan). A subscription can't power a website bot.
- Cloudflare Worker: free tier (100,000 requests a day).
- Safety nets: set a monthly spend limit in the Anthropic console (suggest $20). The Worker also stops after 2,500 AI calls a day (all visitors) and 60 per visitor per hour. Worst case at the daily cap is about $2 to $3 a day.
- Quick answers (greetings, short policy questions like "do you ship to Canada", bare part numbers) use free mode even when AI is on, so they cost nothing.

## Turning on AI mode (about 15 minutes, one time)

1. **Anthropic account:** console.anthropic.com, add a card or $10 credit, then Settings, Limits, set a monthly limit. Settings, API Keys, create a key named `frc-chat`. Copy it somewhere safe.
2. **Cloudflare Worker:** dash.cloudflare.com, Workers & Pages, Create, Worker, name it `frc-chat`, Deploy, then Edit code. Replace everything with the contents of `worker/chat-worker.js` and Deploy.
3. **Add the key:** the Worker's Settings, Variables and Secrets, Add, type **Secret**, name `ANTHROPIC_API_KEY`, paste the key, Deploy.
4. **Connect the chat:** copy the Worker's address (it ends in `.workers.dev`) into `chat-snippet.html` where it says `aiUrl: ''`, and update the snippet in the Shift4Shop Global Footer.
5. **Check:** open the Worker's address in a browser. It should show `{"ok":true,"ready":true}`. Then try the chat on your preview.

Optional: add a KV namespace binding named `KV` to the Worker so the daily and hourly limits are exact across all of Cloudflare's servers.

## Hobby questions ("what's the best shock oil for my 1/10 buggy?")

The assistant answers general RC questions (tuning, setup, gearing, batteries and charging, tires, troubleshooting) from the AI's own hobby knowledge. It leads with a starting point, says what changes it, then shows matching in-stock products from your catalog. Guardrails (set in `worker/chat-worker.js`):

- Products, prices, stock, fit and policy only ever come from your catalog, the manuals and your approved policy text, never from the AI's memory.
- It frames "best" as a good starting point, never puts down a brand, and says plainly when you don't carry the right thing.
- Oil and similar numbering differs by brand (Mugen #300, PT 10K, Tekno CST), so it uses the scale printed in your product name.
- It points to the kit's manual or setup sheet for exact settings, and asks at most one clarifying question.
- Off-topic chat gets one friendly line steering back to RC.

These answers run a little longer than parts answers, so cost per chat is slightly higher (still about 1 to 2 cents on Haiku). Sonnet gives noticeably better judgment on tuning questions at roughly 20 times the price.

## How the assistant knows what fits

Two sources, used together:

1. **Your catalog's own vehicle tags.** Every part is already tagged with the vehicles it fits (75 vehicles today: all the Tekno models, Team Associated, Mugen, HB Racing, Agama, PR Racing, Sparko). This covers every car you carry parts for, with live price and stock, and it picks up option parts a manual doesn't list (pinions, springs, hop-ups). If a name fits several versions ("EB48"), the assistant asks which one.
2. **Manuals, the manufacturer's own parts list.** Loaded now: Tekno MT48 2.0, EB48 2.2 and ET48 2.2 (`data/manuals/*.txt`, built into `site/manuals.json`). A part found in a manual is the strongest answer. Parts whose own name says a different model are marked and never presented as a fit.

Check done on 11/6: 99% of the part numbers read from the three manuals exist in your catalog, and the catalog tags agree with the manuals on 87–100% of parts. The rest are items the tags missed (so the manual adds value) or items you don't carry.

Anything the tags alone settle, the assistant still ends with your standard line: "Please use the instruction manual for the kit(s) listed to verify compatibility and no additional items are necessary before purchasing."

To add a kit: send the manual PDF (or its link) and I'll add it, or copy the format of an existing file and run `node scripts/build-manuals.js`. Brands other than Tekno work the same way. Tekno's other public manuals (EB48 2.0, NB48 2.0, NT48 2.0, ET48 2.0 and the older models) can be added the same way.

The parts lists are read from the manuals by an automated pass, so spot-check a few entries when a new one is added.

## Changing what it says

- **Policy answers:** `site/frc-chat.js`, the `TOPICS` list near the top (keys, `text`, `links`, `follow`). The AI quotes this same text, so one edit changes both modes.
- **How the AI behaves:** the instructions at the top of `worker/chat-worker.js`.
- **Phone, hours, button position, teaser:** `DEFAULTS` at the top of `site/frc-chat.js`.

Run both test files after any edit.

## Preview first, then go live

1. Paste `chat-snippet.html` into Shift4Shop: Settings, Design, Header & Footer, Global Footer (visual editor off).
2. Open the store with `?frcchat=on` on the end of the address. The "Ask us" button appears in that browser only. `?frcchat=off` turns it off.
3. To go live for everyone, change the snippet so it no longer waits for `?frcchat=on`. The search project's `live-snippet.html` shows the pattern, with a `?frcchat=off` emergency switch.

The chat hides itself on checkout and payment pages. Keep your own browsers out of the analytics by opening the store once with `?frcs_owner=1`.

## Privacy

It never asks for personal details. A message that looks like a card number is not shown or kept. The conversation lives in the shopper's browser tab only. In AI mode the question text goes to Anthropic through your Worker. Since 11/29/2026 the Worker also keeps a log for the private Chat Stats page: the first 200 characters of each typed question with emails and phone numbers masked (text cleared after 90 days), counts of order lookups (never the order number or email), and no IP address. Analytics events carry only the topic or search words, with emails and phone numbers removed: `chat_open`, `chat_topic`, `chat_search`, `chat_no_result`, `chat_ai_answer`, `chat_ai_error`, `chat_feedback`, `add_to_cart`, `chat_call_click`, `chat_product_click`. `chat_no_result` and thumbs-down `chat_feedback` show what to improve next.

## Rollback

Open the store with `?frcchat=off`, or delete the snippet from the Global Footer. To remove everything, delete the files listed above and push.

## 11/27 afternoon: AI connected in the private preview
- Preview loader points at the `frc-chat` Worker. Verified on the live site (preview only): parts/fitment (Haiku, about 2 s), setup (Sonnet, about 7 s), plain search, order/coupon/returns (answered without AI), thumbs down with reason saved to D1 `chat_feedback`.
- Fixed: the 5.5 models return `thinking` blocks; the Worker now passes them back unchanged. Haiku runs with thinking off, Sonnet at medium effort. If the API refuses those settings the Worker retries once with defaults (`fallback: true` in the reply).
- Fit wording: a part on the kit's own list is a confirmed fit; a name that mentions another vehicle means the part is shared (Pete, 11/27).
- Widget: no coupons button during a sale, thumbs on search answers, setup sheet buttons sorted (factory first, blank last), AI retries 3 minutes after repeated errors.
- Waiting on Pete: one more run of `1-put-chat-online.cmd` to pick up the "no invented product specs" wording. Confirm the screenshotted API key was deleted.
- Next: tire recommendation and compound charts per tire brand; Tekno factory baseline setup table.
- 11/27 1:40 PM: thumbs-down choice "Couldn't find what I need" added (Pete OK). Tire size rule and JConcepts / Pro-Line compound notes added to the instructions; Gold, Silver, Pink confirmed by Pete. Source list: data/tires/tire-guide.json.
- 11/27 1:50 PM: JConcepts section follows their 2026 compound chart; Pro-Line section follows their Tire Compound Guide (links from Pete). Rock crawling compounds (G8, PR) left out: not a racing condition and not stocked (Pete). Live test after the 1:43 PM deploy: EB48 2.2 cold clay question now stays in 1/8 buggy size, says what is out of stock, and refuses the 2.2" tire. Pro-Line section waits on one more deploy.
- 11/27 2:10 PM: Tekno factory box-stock setups read from the baseline sheets on the kit pages into site/setups.json (EB48 2.2, NB48 2.2, ET48 2.2, NT48 2.2, MT48 2.0, ET410.2, SCT410 2.0). kit_docs returns them as factory_setup; instructions updated (needs one more Worker deploy). Held for Pete: three spring part numbers whose catalog name says the other end of the car (see held_for_pete in the file). No factory sheet yet for EB410.2, SCT410SL, MT410 2.0.
- Kit matching now finds kits with no "Kit" in the name (HB Racing Evo3 / World Spec / D8 RS / D2 Evo / D4 Evo3, Mugen MBX8R). Checked live.
- Progress lines while the bot works ("Checking the EB48 2.2 setup sheet…"). Word-by-word streaming not built yet.
- Shift4Shop cache cleared 2:08 PM from Store Settings > General > Performance > Clear Cache (never the Themes page).
- Order lookup: design proposed to Pete, not built. Hub tables seen (schema only): orders, order_ship_to, shipments, shipment_items, order_tracking, order_items.
- 11/27 2:20 PM: Springs released as printed on the sheets (Pete: descriptions are right and some fit both ends). Rule added: always label front/rear and front/center/rear. Live test after the 2:13 PM deploy: EB48 2.2 camber -2/-2 and ET48 2.2 oils 550/650, diffs 10k/10k/5k all correct. Bug found and fixed: on the next question the bot doubted its own earlier checked answer (history now notes which lookups backed each answer). Suspension words (camber, toe, droop, diff...) now go to the stronger model.
- Tekno tuning guide (EB48 2.2 manual pp. 27-29, in our words) added to site/setups.json as guides.tekno; kit_docs returns it as tuning_guide for the EB48 2.2 and, with a caution about part numbers and starting numbers, for every other Tekno kit (Pete: much of it fits brand wide). Needs one more Worker deploy.
- 11/27 2:45 PM: Word-by-word answers built (Worker streams text and rebuilds the message; anything unreadable falls back to the plain call). Order lookup built: new Worker `frc-order-status` (worker/order-status/, no public address, asks Shift4Shop's Orders API by invoice number and compares the email itself; returns status, dates, method, tracking only), reached from frc-chat by service binding ORDERS at POST /order (6 tries/hour/visitor, 300/day). Chat window: "Look up my order" form on the tracking answer and via [[order]]; the order number and email never go to the AI. Pete chose Shift4Shop as the one source for all order questions. Deploy order: frc-order-status file 1, then frc-chat file 1, then frc-order-status file 2 (Shift4Shop private key and token).
- 11/27 4:52 PM: Pete made a separate Shift4Shop REST API app "FRC Order Lookup" for the order feed and saved its private key and token with file 2. Live test: a made-up order number and email returns "not found" in about 2 seconds through the chat form, so the keys are accepted. A real order (found path) still needs Pete to try one of his own. Word-by-word answers confirmed live at 2:35 PM.
- 11/27 5:05 PM: Order lookup confirmed by Pete with a real order (found, tracking link opens USPS; wrong email says not found). Factory setups added for EB410.2 (manual p31), SCT410SL (p30) and MT410 2.0 (p29): all ten Tekno kits are now in site/setups.json. Next: Team Associated, Mugen, HB Racing baselines and their manuals' setup pages.
- 11/27 5:20 PM: Team Associated factory setups read from the factory sheets on the kit pages: B7.1 (carpet), B7.1D (dirt), B84 (carpet), B84 Classic, B84.1, B84.1D, T84, T7, SC7, RC8B4.2e, RC8B4.2 nitro, RC8B4.2 Euro (12 kits; 22 kits in site/setups.json). To confirm with Pete: B84 Classic and RC8B4.2 Euro use the standard kits' sheets on their pages. Caster block tick boxes left out.
- 11/27 5:30 PM: Pete pointed at Team Associated manual tuning pages. Added guides.ae_b84 (RC10B84.1 manual p23, arm mount pill inserts, in our words) for B84.1 / B84.1D, and with a caution for other RC10B84 / T84 kits. Guides can now apply to a kit family (`like`). AE's own setup sheet list was compared with the kit pages: the kit pages already carry everything AE lists for the 12 kits. To do: check the other AE manuals (B7.1, T7, SC7, T84, RC8B4.2) for tuning pages; read the team driver sheets as references; Mugen and HB factory sheets.
- 11/27 5:40 PM: Team Associated manuals are 26 pages; tuning tips are on pages 22-23. Read in: guides.ae_b7 (B7.1 manual p22-23: gear ratio chart, gear mesh, diff height, slipper, caster, camber, rear pill inserts, beginner tips) and guides.ae_t7 (T7 p23: gear ratio chart, gear mesh, diff height). Still to read: SC7 p22-23, T7 rest of p22-23, B7.1D (verify same as B7.1), T84 rear pill section, RC8B4.2 / RC8B4.2e (p23 is assembly; tuning pages are elsewhere). Then team driver sheets as references; Mugen and HB factory sheets.
- 11/27 5:50 PM: Team Associated manual tuning pages now read in for B7.1 + B7.1D (p22-23), T7 (p22-23, own gear chart), SC7 (p23 gear chart and gear mesh only), B84.1 / B84.1D (p23 pill inserts), RC8B4.2e (p25 droop settings; RC8B4.2 nitro and Euro get it with a caution). Gear mesh rule also in the Worker instructions (deployed by Pete 5:16 PM). Note: RC8B4.2e manual says rear droop shock length 126 mm; the factory sheet says 125 mm; the guide tells the bot to give both. Next: SC7 p22 and rest of p23, T84 and B84 own pages, RC8B4.2 nitro manual; then team driver sheets as references; Mugen and HB factory sheets and manuals.
- 11/27 6:00 PM: Confirmed from the manuals: SC7 p22-23 match the T7's (own gear chart); B84 and T84 p23 are the same pill insert page as the B84.1. RC8B4.2 nitro manual (30 pages): added guides.ae_rc8n with the 4-shoe clutch build (p24), brake linkage starting gap (p21) and droop (p29). No carburetor or needle tuning in the AE manual. Pete wants nitro engine tuning and clutch info wherever a manual has it. Guides: an exact-kit guide now always wins over a family guide. Next: team driver sheets as references; Mugen and HB factory sheets and manuals (look for engine, clutch and tuning pages); engine makers' manuals for needle tuning.

## 6:10 PM 11/27: HB Racing and Mugen setups and guides
- `site/setups.json` now has 33 kits and 16 guides. Added HB Racing (E8T Evo3, D8T Evo3, D8 World Spec, E8 World Spec, D8 RS, D2 Evo, D4 Evo3) from the factory baseline sheets on the kit pages, and Mugen (MBX8R, MBX8R ECO, MBX8TR, MBX8TR ECO) from the manual build steps only (no Mugen factory sheet on file; mugenracing.com cannot be read by the tools).
- Guides: HB manual pages (rear settings table, clutch, throttle linkage, D8T engine mount cams, D2 Evo kickup/caster/pills/slipper, D4 Evo3 diff oils and toe table) and the Mugen MSR off-road tuning guide Pete attached, plus the MBX8R nitro manual's starting, stopping and troubleshooting pages.
- HB sheets print some camber and toe values with no sign: stored as printed with a note. D4 Evo3 base sheet (30/200/15) and build steps (#10,000/#100,000/#10,000) disagree on diff oil: both stored.
- Widget: `fitGuide` cuts a long guide to the topics matching the customer's question and lists the rest in `more_topics`, so a tool result stays under 8800 characters.
- Worker: prompt mentions `more_topics`, unsigned sheet values and nitro questions; SMART_RE adds clutch, slipper, engine, nitro, needle, break-in, stall, idle, glow, brakes, linkage. Needs Pete's double-click to deploy.
- Waiting on Pete: check the HB and Mugen tables; MUGE2027 has no Replacement Parts tab (he said yes to building the list for review).

## 6:05 PM 11/27: team driver sheets (started)
- `setups.json` has a new `drivers` block keyed by kit SKU. First kit: B7.1 (ASC90046) with Chad Due (topsoil), Brady Carrico (CRC black carpet) and Brent Thielke (dirt). The sheets are image-only PDFs, so each is read by eye.
- Widget: `kit_docs` always returns `driver_sheets` (one line each); `driver_setups` (full numbers, at most two) only when the question names a driver, track, surface or asks about team drivers (`pickDrivers`).
- Still to read: B7.1D (2), B84 (10), T7 (3), SC7 (1), RC8B4.2e (3), RC8B4.2 nitro (6, shared with the Euro kit). Tekno and HB kit pages have no driver sheets.
- MUGE2027 Replacement Parts list (89 parts) approved by Pete and handed to his website chat; this chat does not edit product pages.
- 6:20 PM: B84 (ASC90050) driver sheets read: Due, Rivkin, Robinson, Carrico, Kaerup, Ongaro, Landen, Gonzales, Horne, Batta. Matching now ignores filler words (run, team, oil...) so "what do team drivers run on carpet" brings the carpet sheets. Left: B7.1D (2), T7 (3), SC7 (1), RC8B4.2e (3), RC8B4.2 nitro (6).
- 6:40 PM: remaining Team Associated driver sheets read: RC8B4.2e (Jung, Kaerup, Rose), RC8B4.2 nitro (Ongaro, Robinson x2, Kaerup, Donnelly, Jung; the Euro kit points at the same list through `driver_same_as`), T7 (Landen, Rayls, Holmberg), SC7 (Wautlet). The B7.1D page's two sheets are the same combined B7.1 / B7.1D forms as the B7.1's Due and Thielke, so they are copied, not re-read. Raw readings are in `data/drivers/rc8-notes.txt`. All 28 driver sheets on the kit pages are now in.
- 6:35 PM: Pete's preview test showed the bot saying it could not read driver sheets. Causes: (1) `setups.json` was fetched with no version, so his tab had an older copy; it now carries the same 10-minute version as the script. (2) The tool note and the Worker prompt still said the other sheets could not be read; both now name `driver_setups` as readable. (3) The "(Checked with tools: ...)" history note showed in an answer; `parseReply` now strips it. Worker change needs Pete's deploy.
- 6:45 PM: Pete asked "team driver setup for dirt RC8B4.2e" and the bot could not find the electric kit (the assistant passed the name with extra words, e.g. "RC8B4.2e (electric)"), then borrowed the nitro sheets. `findKitItem` now also looks for a kit's whole model name as a run of words in the text, and "electric"/"nitro" picks between a model's two versions. Different models (MBX8 vs MBX8R, EB410 vs EB410.2) still never match.

## 1:40 PM 11/28: Tekno pro driver sheets
- Pete supplied three sheets as images: Jared Wiggins EB410.2 (Bark River, outdoor loose, 6/2026) and Jared Tebo NB48 2.2 (Stateline Cheese City 2026; IFMAR Worlds Thornhill 2026). Read by eye; raw readings in `data/drivers/tekno-notes.txt`.
- Tekno's own filled sheets read from teknorc.com (`/wp-content/uploads/setup_sheets/<dir>/`): EB410.2 x5 (Hooks black carpet 3/2022, Wiggins medium-grip clay 12/2021, Hooks JC Nationals 10/2021, Hooks Thornhill turf 11/2019, Wiggins baseline 11/2019), ET410.2 x1 (Quast, Toy Box 2/19/2022), SCT410SL x3 (Bernard N. Georgia Shootout 4/2023, Wiggins 1/8 track baseline 1/2023, Fletcher SmacTrac glued).
- Tekno lists no filled sheets for EB48 2.2, NB48 2.2, ET48 2.2, NT48 2.2 or SCT410 2.0; the MT48 2.0 and MT410 2.0 pages show no Setup Sheets section.
- Each Tekno entry carries a `source` line saying it has no button on our kit page yet. Getting the sheets onto the kit pages is a job for the website chat.
- No Worker change; data only.
- 2:05 PM 11/28: the website chat reported Tekno sheets 1 to 9 were already live on the kit pages as JPG files (`/assets/images/FRC-Tekno-...jpg`, three-line buttons). The chat's page parser only read PDF links, so it did not see them. Fixed: `parseKitPage` reads PDF and image sheet links inside the Setup Sheets tab and builds the title from the driver and event lines; `docsHtml(kit, picks)` puts the sheet matching the driver setup just given first (`sheetFor`: driver's last name + yyyy-mm in the file name) and labels image sheets "(image)". The nine Tekno entries' `source` lines now say the sheet is on our kit page.
- 2:15 PM 11/28: Pete: older setup sheets can be stale because option parts came out since; kit pages should list current sheets going forward (he is fine with the nine Tekno sheets live now). Bot: a driver setup dated two or more years back now carries an `age_note` telling the assistant to say the year and that newer option parts may not be on it. The three sheets from a public sharing site stay bot-only.

## 10:40 AM 11/29: HB Racing and Mugen driver sheets from Pete
- Six filled sheets read by eye (readings in `data/drivers/hb-mugen-notes.txt`): Mugen MBX8 ECO and MBX8 nitro, Ryan Maifield, Thunder Alley, 2/2021 (filed under MUGE2028 / MUGE2027 with a caution that they are on the earlier MBX8 forms); HB D819RS, Ryan Pavidis, SoCal base, 1/2022 (filed under D8 RS HBS204900 with a caution); HB D8T Evo3, Jared Tebo, ROAR Nationals, 6/2023; HB D2 Evo, Erik Everett, SO Raceway, 7/6/2024; HB D4 Evo3, Mason Fuller, HobbyPlex practice, 10/26/2023.
- Two blank Mugen forms (MBX8R nitro Ver. 2110N, MBX8TR Ver. 2301N; editable PDFs credited "Arn0 - PetitRC") are for the kit pages only.
- All six are two or more years old, so each gets the older-sheet note. Waiting on Pete: is the D819RS the same car as his D8 RS, and do the MBX8 sheets belong with the MBX8R kits.
- 10:35 AM 11/29: Pete wants the staleness warning universal. Every driver setup answer now closes with one line (a sheet shows the car as run on the date listed; newer kit versions, option parts and setup sheets may be available); sheets two or more years old still name their year. Pete also chose to put all eight HB/Mugen files on the kit pages (handoff sent), with the same disclaimer on the Setup Sheets tabs.
- 11:10 AM 11/29: the website chat put all eight HB/Mugen files live (file names carry driver and year-month) and added the disclaimer line to 32 Setup Sheets tabs. Checked from the preview: the bot's page reader sees every new sheet, each file loads, and each driver sheet matches its setup (score 2). The six entries' `source` lines now say the sheet is on the kit page; the nitro Maifield conditions now read low to medium traction (both boxes ticked on the full-size original).
- 11:25 AM 11/29: live test showed the bot repeating a sheet's `source` line to the customer ("supplied to us on 11/29/2026..."). The widget now strips `source` from what the assistant sees and passes only a `button` hint (button exists / no button).

## 12:15 PM 11/29: Chat Stats page (Pete: "can we add the chat bot metrics ... so i can see it myself? Before going live", "can we see what their asking")
- New files: `worker/chat-stats.js` (log + numbers) and `worker/chat-stats-page.js` (the page). `chat-worker.js` imports them; wrangler bundles the three files.
- Log: D1 table `chat_log`, one row per event: `q` typed question (model, tokens, turn, masked text), `r` follow-up AI step (tools used), `order` (found / not_found / unavailable / busy only), `limit`, `error`. Writes happen after the reply (`ctx.waitUntil`) and can never stop an answer. Question text is cleared after 90 days; counts stay.
- `chat_feedback` gains a `test` column (added once with ALTER TABLE; existing rows untouched). Feedback text is now masked on the Worker as well as in the browser.
- Owner's own browser (`frcs-owner` flag, set by opening the store once with `?frcs_owner=1`): the widget used to skip sending thumbs; it now sends them, and AI calls and order lookups, with `test: true`. The page can show Everyone, Customers only, or My tests only.
- Page: `GET /stats` on the Worker (shell only, strict CSP with a per-load nonce, noindex, no-store). Numbers: `POST /stats/data` with the stats key (secret `STATS_KEY`, 16+ characters, compared in constant time, 8 wrong tries an hour per address, same-origin only). Key is made by `3-add-stats-key.cmd` (copied to the clipboard, not shown on screen).
- Shows: helpful rate, questions, conversations, order lookups, estimated AI cost, problems, questions per day (per hour for Today) by model, thumbs-down reasons, the rated answers with question and answer, every typed question (filter box), what the assistant looked up, ratings by kind of answer, AI use per model.
- Estimated cost uses Anthropic list prices checked 11/29/2026 (Haiku 5.5: $0.10 in / $0.50 out / $0.125 cache write / $0.01 cache read per million; Sonnet 5.5: $2 / $10 / $2.50 / $0.10). Update `PRICES` in `chat-stats.js` if they change.
- Streaming fix: the usage record now merges the start and end events, so input tokens are no longer lost on streamed answers.
- Tests: `node test/stats.test.mjs` (47 checks, real SQL through Node's SQLite). No added cost: Workers and D1 free plans.
- Needs Pete: double-click `1-put-chat-online.cmd`, then `3-add-stats-key.cmd`. Store privacy policy may want a line that chat questions are saved to improve the assistant (his call).

## 2:10 PM 11/29: oils across brands (Pete's test of "what shock oil for a B7 on carpet")
- Bugs he found: oils outside the recommended range were shown (52.5 and 55 WT for a 30 to 35 WT answer); the follow-up read weights off part numbers (XTR325 as "25 WT") and did not keep the earlier numbers.
- Pete's oil brand order: PT Racing, Flash Point, XTR, Mugen last (Mugen oils are being sold off). He carries no ProTek oils.
- Widget: `WT_SCALES` (Team Associated's own WT chart; XTR's chart as published by RSRC; both read 11/29/2026), `oilInfo` (rating and cSt for every catalog oil), `oilFinder` / tool `oil_finder` (in-stock oils matching a viscosity or range across brands, store brand order, `show_first`). `search_parts` puts oils in the same order and adds each oil's `rating`.
- cSt = CPS = Mugen #. XTR 52.5 WT is not on XTR's chart: read halfway between 50 and 55 (675 cSt). Team Associated 50 WT: 650 cSt used (two charts say 650; the RSRC copy of the Associated chart prints 640).
- Worker: tool `oil_finder`, oil rules in the instructions, follow-ups keep earlier numbers, and the stronger model also answers the next two follow-ups after a setup question. Stats page labels the new tool. Needs Pete's double-click on `1-put-chat-online.cmd`.
- Hub Chat Stats tab needs the label for `oil_finder` ("Matched oils across brands"): one line for the hub chat.
- 2:35 PM 11/29: bottle sizes (Pete): PT shock 4 oz, PT diff 2 oz, Flash Point 75 ml (shock and diff), Mugen 50 ml (shock and diff), XTR as printed in the product name (200 ml shock, a few 100 ml; 100 ml diff). `oilInfo` adds `size`; `oil_finder` adds `size` and `per_oz` and tells the assistant to give the size with the price. Widget only, no Worker change.

## 5:10 PM 11/30: optional note after a thumbs down (Pete: "Yes")
- Chat window: after a thumbs down and a reason, an optional 200-character box ("Want to tell us what went wrong?"). It shows only when the Worker's reply to the thumbs down says `comments: true`. Hidden trap field `website`.
- Worker: `POST /feedback` with `{comment, fid}` attaches the note to the thumbs down with the same `fid`, only if that row is a thumbs down from the last hour with no note yet. 5 notes an hour per visitor. Links removed, emails and phone numbers masked. Strong language kept with `cflag = 1`. Notes are never shown on the site and never sent to the AI.
- D1 `chat_feedback` gains `fid`, `comment`, `cflag` (added with ALTER TABLE, existing rows untouched).
- Stats page: the note shows under the answer; flagged notes are folded behind "Show it". Hub tab needs the same two columns (note for the hub chat).
- 5:45 PM 11/30: small x on the floating chat button shrinks it to its icon (Pete: "do 1"). Remembered in that browser (localStorage frcc-mini); the teaser bubble stays off while it is small. Widget only.
- 5:50 PM 11/30: go-live prep. Test data cleared (backup tables chat_log_backup_20261130 and chat_feedback_backup_20261130 in D1). DAILY_CALLS set to 1000 in wrangler.jsonc on Pete's PC (backup wrangler.before-cap-1000.jsonc.bak); needs his double-click. Hub variable CHAT_DAILY_CALLS must follow (hub chat). Pete plans a post to stress test, then trim the cap with real data.
- 6:20 PM 11/30: unit written as CST everywhere (Pete: cSt looked odd next to CPS and WT, and the bottles say CST): widget ratings, setups.json values, tool instructions, Worker prompt. Worker copy staged on Pete's PC, rides along with his next double-click (not required: the widget and data carry it).

## 6:55 PM 11/30: every answer is kept (Pete: "so i can see the answers all the time no matter the thumb")
- D1 `chat_log` gains `a` (answer text, up to 1,500 characters, line breaks kept, emails and phone numbers masked) and `qid` (question id from the chat window, ties the steps of one answer to its question). Answer text is saved on the step that finishes the answer; cleared with the question after 90 days.
- Chat window sends `qid` with every AI call of a question. Stats page shows "Answered:" under each question in "What customers asked" (filter searches answers too). Quick-answer buttons and other non-AI replies are fixed store text and are not logged.
- Hub tab needs the same (note for the hub chat). Privacy line should say questions and answers are saved.
- Stress test started 6:37 PM 11/30 via the preview link posts (FB, IG). First visitor asked 3 questions; Pete: "first guy loves it".

## 12/1/2026 (Holiday theme day)
- Store confirmed on the Holiday theme at 8:02 AM; bot now says CST in its own sentences (double-click took effect).
- Rebuilt the three post pictures in Holiday colors (gold #E4B04D, green #0B2522, red #C80F2E): /mnt/user-data/outputs/chat-post/ask-fierce-rc-holiday-1..3.png. Sent to Pete; he swaps them on FB/IG himself.
- My 4 test rows (ids 84-87) deleted from chat_log; table back to 30 rows, max id 83.
- Pete changed the Instagram bio link to https://www.fiercercsolutions.com/?frcchat=on (10:43 AM). REVERT to plain fiercercsolutions.com when the chat goes live for everyone (remind him).
- 11:30 AM: Worker prompt rule added after Pete flagged the 9:11 PM 11/30 answer (xb2c 26 diff fluid carpet): diff type comes before diff oil. No factory_setup / unknown kit -> no oil range, no oil_finder, no oils shown; ask gear vs ball first; ball diff = no fluid, adjust slip (general, point to manual); never state from memory which kits use ball/gear diffs. chat-worker.js md5 a6252ad8... staged on Pete's PC, waiting for his double-click on 1-put-chat-online. Then test "xb2c 26 diff fluid carpet" and "b74.2 high bite carpet setup" in the browser and delete my test rows.
- 11:25 AM: Softened the diff rule after Pete's point (customer said "diff fluid", so the answer was fine, the caveat was just buried). Now: asked for oil/fluid by name -> answer with range and oils, but FIRST sentence says oil is for gear diffs only, ball diffs take no fluid, ends by asking which diff. Vague diff question (no oil/fluid word) -> ask ball or gear first, no oils. chat-worker.js md5 8f6110db... staged on PC. Waiting on Pete's double-click, then test both cases and delete my test rows.
- 11:25 AM-ish test after Pete's double-click (deployed): "xb2c 26 diff fluid carpet" -> first sentence says oil is for gear diffs only, ball diffs take no fluid and adjust for slip, then range 3K-7K CST, oils shown, ends asking gear or ball. "what diff should I run on carpet" -> asks which vehicle and gear vs ball, no oils. My 4 test rows (ids 88-91) deleted; chat_log back to 30 rows, max id 83.
- 11:25 AM idea (PARKED, Pete said not yet): add setup sheets/manuals for brands we don't carry (e.g. Xray) so the bot can answer and sell oils/tires/parts. Plan if he revives it: check chat stats for questions about uncarried brands first, link to the maker's own sheet page instead of copying numbers, pilot one brand. Pete also noted the XB2C answer was already good without a sheet and likely a sale.

## 12/1 11:40 AM - Chat LIVE for all visitors
- Shift4Shop Global Footer edited (Pete OK'd): chat snippet gate changed from "only if frcchat-preview=1" to "unless frcchat-preview=0". Everything else in the footer untouched. Page cache cleared.
- Verified on the live store with the preview flag cleared: Ask Fierce RC button + greeting bubble show (desktop).
- Backup of the footer BEFORE the change: backups/global-footer-backup-2026-12-01.html (sha256 aa9c3ecf...7666, 9,912 chars). Global undo = paste that back into Settings > Design > Header & Footer > Global Footer, Save, Clear Cache.
- ?frcchat=off only turns the chat off in ONE browser (not a global switch).
- TODO for Pete: set IG bio link back to plain fiercercsolutions.com; change "not live yet / use the link" wording in posts. Then draft the Constant Contact "try the chat" email (draft only; Affirm banner + disclosure).

## 12/2 6:55 PM - Near-match kit rule (staged, waiting on Pete's double-click)
- Trigger: customer typed "do you have any eb2.2"; bot said "we don't have EB2.2, is it the EB48 2.2?" and showed spindles/driveshafts picked by catalog tag.
- Fix (worker/chat-worker.js prompt): a clear single near-match kit name is treated as that kit; first sentence answers yes/no with price and stock, kit shown via [[show:]], then ONE question (kit or parts). Parts shown only if kit_parts confirmed (manual/option) or exact-vehicle tag + manual-check sentence. Two possible versions -> ask which.
- Tests 298 / 74 / 67 pass. Pushed (05713be, merged main's search fix). PC chat-worker.js md5 2159d4cb...; backup chat-worker.before-near-match-20261202.bak.
- After deploy: ask the bot "do you have any eb2.2" on the live site and check the answer (Pete's phone/desktop; tag test rows or delete after).

## 12/2 6:55 PM - Near-match kit rule DEPLOYED and tested live
- Deployed from Pete's PC (version 5e39bf4f). Live test "do you have any eb2.2": answered "Yes, we carry the Tekno RC EB48 2.2, $699.99, currently out of stock" + Waiting List note, showed the kit card (TKR9005, out of stock), then asked kit or parts and showed in-stock EB48 2.2 parts (Exotek steering set etc.). Test rows 100-101 deleted (baseline back to max id 99 + earlier).
- Note: ?frcs_owner=1 did not tag the test rows (test=0); delete my test rows by id.

## 12/2 6:58 PM - Fit-check rule DEPLOYED and tested live (version 05277c7d)
- Prompt: before showing or mentioning ANY parts for a named kit, call kit_parts and use only what it returns (manual/option confirmed; catalog_tag with manual-check sentence; other_model not a fit; none -> offer phone).
- Live: "do you have any eb2.2" -> yes, EB48 2.2 $699.99 out of stock + Waiting List, kit card only, asks kit or parts. "parts, steering" -> kit_parts: 4 replacement-list parts + Exotek option set, all in stock, with live prices.
- PC chat-worker.js md5 27b81063...; backup chat-worker.before-fitcheck-20261202.bak. Test rows 102-105 deleted.

## 12/7 12:40 PM - Parts-first and honest "limited selection" answers (built and tested, NOT deployed; waiting on Pete's OK)
- Trigger: 12/7 11:58 AM a customer asked for RC8B4.2e parts ("none of the part numbers are showing up... do you actually have some in stock?"). The bot led with the kit being out of stock (he did not ask about the kit) and listed screws, grease, washers, gasket, o-rings and an out-of-stock ballstud.
- Pete: lead with the answer; don't bring up the kit unless asked; grease/screws fit any kit, so they are useless as "parts for this kit"; be honest that our selection for some kits is very limited, we plan to stock more in the near future, and if they need something now we can most likely have it shipped direct the same day. Fastest contact: sales@fiercercsolutions.com, or call. Never say why it is limited.
- Kit page check (read-only, all 45 kit pages): RC8B4.2e has 6 replacement + 3 option rows, all general hardware/supplies; RC8B4.2 nitro and Euro 8 each (1 fuel bottle); HB D2 Evo 9 kit-specific in stock; every other kit with a list has 8 to 96. Serpent, Sparko, Kyosho, MSB1 and Pro2 SC10 pages have no parts list.
- Widget (site/frc-chat.js, kit_parts): rows get generic: true for general hardware and supplies (GENERIC_RE: screws, nuts, washers, grease, oils, thread lock, bearings, o-rings, ballstuds, gaskets, clips, shims, tools...), generic rows sort after kit-specific ones; new kit_specific_in_stock (in-stock, in-catalog, not generic, over the kit's whole list, not just the words asked) and limited_selection when it is under 5 (LIMITED_UNDER).
- Worker prompt (worker/chat-worker.js): the near-match kit answer is only for questions about the kit itself; a parts question goes straight to kit_parts, no kit stock, no kit card, no kit-or-parts question. New "Parts for a kit" rule: no generic items unless asked for; in-stock questions show only in-stock parts; limited_selection -> first sentence says very limited, plan to stock more soon, most likely shipped direct the same day from our distributor, send part numbers from the manual here, email sales@fiercercsolutions.com or call; no reason given; no promises for unlisted parts; [[call]] and [[docs]]. Part numbers from the customer are looked up one by one with search_parts.
- Tests: chat 312, worker 77, stats 67, engine and prefix pass. Backups: /tmp/frc-chat.js.bak-20261207, /tmp/chat-worker.js.bak-20261207 (container); PC backup to be made before deploy.
- To deploy (after Pete's OK): push to main (widget via GitHub Pages, refreshes within 10 minutes), back up and replace C:\Users\pete\Downloads\frc-hub\frc-chat\chat-worker.js, deploy the Worker from the PC, then ask the bot the RC8B4.2e question live and tag/delete the test rows.

## 12/7 12:29 PM - Limited-kit change DEPLOYED (widget 30c8d94, Worker 2aea521e-ef30-4aa2-9886-633886f1d500); live test half right
- Pete said "go live" 12:26 PM. Pushed main 30c8d94 (Pages run 47890690777 success); PC chat-worker.js backed up to chat-worker.before-limited-kits-20261207.bak (md5 27b81063...), replaced (md5 c192ab14...), deployed with 1-put-chat-online.cmd.
- Live test (rows 119-120, Haiku): limited wording, plan to stock, same-day direct ship, sales@ and phone all came through, with [[call]] and [[docs]]. But it still opened with "Yes, we carry the RC8B4.2e kit... out of stock" and listed and showed screws, grease and o-rings.
- Follow-up fix (built, tested, waiting on Pete's OK): kit_parts now leaves generic hardware/supplies out unless the part words ask for them (generic_hidden says how many); limited_selection is an object with note and answer_first ("Honestly, our parts selection for the RC8B4.2e is very limited right now, but we do plan to stock more in the near future."); prompt: a parts question never mentions the kit itself (no carry/price/stock/Waiting List/kit card), search_parts is only for kit-itself questions, start with answer_first word for word, no product cards when nothing non-generic is in stock. Tests chat 313, worker 77, stats 67.

## 12/7 12:36 PM - Limited-kit fix DEPLOYED and tested live (widget a2d519e, Worker ebe5597e-f423-4aa8-ac7b-581191e271cb)
- Pete OK'd 12:33 PM. Pushed main a2d519e (Pages run success); PC chat-worker.js backed up to chat-worker.before-limited-kits-fix-20261207.bak (md5 c192ab14...), replaced (md5 924f0858...), deployed with 1-put-chat-online.cmd.
- Live, his exact RC8B4.2e question: "Honestly, our parts selection for the RC8B4.2e is very limited right now, and we have no kit-specific parts in stock at the moment. We do plan to stock more in the near future. If you need something now, we can most likely have it shipped direct to you the same day from our distributor..." + send part numbers here, sales@fiercercsolutions.com or call. No kit mention, no product cards; manual, setup sheets and Call buttons shown.
- Control "do you have front arms for my mt48 2.0": TKR9616 in stock $21.49 from the replacement list, card shown. Unchanged.
- Test rows 119-124 deleted from chat_log (Pete OK'd).

## 12/8 12:45 PM - Charge questions and the home page "green price" (built and tested, NOT deployed; waiting on Pete's OK)
- Trigger: 12/8 10:28 AM a customer wrote "the hobbywing i just purchased in green said after discounts it would be $69", then "i just made an order and i was charged wrong". The bot searched for a green Hobbywing (none), asked for the model, then gave a stock order-lookup answer. Pete emailed him: nothing was wrong.
- Pete: "the green" is the green deal price on the home page Clearance Blowouts (Hobbywing) cards, "after sale discounts at checkout". Checked live: e.g. QuicRun WP 10BL120 card $59.99 crossed out, $39.00 green; its item page shows $52.00 sale price, the rest comes off at checkout. On charge questions the bot should only promise "we'll check it" (Pete).
- Worker prompt only (worker/chat-worker.js): new "Price and charge questions" rule: don't search by color/description; explain the green deal price (item page and cart show the higher listed price, discount is its own line at checkout), shipping under $100, Illinois sales tax, military/team group price; email the order number to sales@fiercercsolutions.com (fastest) or call, we'll check it; never say right/wrong, never promise a refund or price change; build on an earlier answer; [[call]], no [[order]] (the lookup shows status and tracking only). Tests: chat 313, worker 78, stats 67.

## 12/8 1:03 PM - Charge-question rule DEPLOYED (main c9255b8, Worker 31d92d2b-2cf4-49ec-8c3f-544ce56dd3fb)
- Pete said "Go live" 1:00 PM. PC chat-worker.js backed up to chat-worker.before-charge-questions-20261208.bak (md5 924f0858...), replaced (md5 b2def311...), deployed with 1-put-chat-online.cmd.
- Live test (his exact two messages): first answer explained the green home page price, cart vs checkout discount line, shipping and Illinois tax, then sales@ (fastest) or phone, [[call]] only. But it opened with "This is a charge question, so I won't search for the product." Follow-up built on it ("Include the item and the amount you expected"), no repeat. Test rows to delete after Pete's OK.
- Follow-up fix built and tested (not deployed, waiting on Pete): rule ends "Just answer: never say that this is a charge question or that you are not searching." Tests chat 313, worker 78, stats 67.

## 12/8 1:14 PM - Charge-answer wording fixed live (main 34cd034, Worker 016b0d1e-c9d7-44f2-ba6a-ef279b9b2e22)
- Pete said "Yes" 1:09 PM. First correction (a1e078b, Worker 3e6afdae, PC backup chat-worker.before-charge-wording-20261208.bak md5 b2def311) still opened with "This is a price question, so I won't search for the product."
- Reworded (same approved fix): rule now says "answer from the facts below with no tool call" and "Start with the explanation itself, for example ..."; "Never say what kind of question it is or what you are or are not looking up." Deployed 1:13 PM (PC md5 9162950...).
- Live test: "That green price is what it costs after the sale discount comes off at checkout. Your item page and cart show the higher listed price until then ... email your order number to sales@fiercercsolutions.com (fastest) or call us, and we'll check it." [[call]] only. Clean.
- Test rows 128-131 deleted (Pete OK'd).

## 12/11 9:41 AM - Product specs from our own pages + quieter kit-name typo fix (Pete: "you take this over and deploy when ready")
- Started from Duet's branch bot-specs-typos (cbc0073, two Dec 10 problems: "I'm assuming you mean the Tekno ET48 2.2 ... correct me if not" for "ET4B 2.2"; bot said 3x it had not seen the ProTek 170SBL spec sheet though our page lists the specs). Reviewed v1 and v2; Pete handed it over.
- Added on top: parseSpecs decodes entities instead of dropping them (&ndash;/&#8211; -> "-", &times; -> "x", &lt;, any numeric entity), and only reads the Description tab's own description (or the tab itself), never anything inside an itemprop="review" block; short description only when there is no tab. Prompt: kit example "(1/8 buggy)"; specs may be compared with the customer's setup using general RC knowledge (full 2S LiPo is 8.4V, 7.4V-max servo needs a BEC at or below 7.4V), say when borderline. ET4B 2.2 kept as a clear ET48 2.2 match (one character off vs two for EB48); the bracketed type catches a mix-up.
- Tests: chat 334, worker 83, stats 67, engine and prefix pass. Live read-only reader check on PTK170SBL (1003 chars), SAVSC0352 (701), TKR9616 (352), HW30113304 (886), HW30113400 (745), HW38010803 (579): same as Duet's v1 check.
- Deploy plan: merge to main (site via GitHub Pages), wait 15+ min for the loader cache, then worker from the PC; replay the Dec 10 servo chat, "will the 170SBL run on 2S?", "ET4B 2.2", "eb2.2", "mt48", "E48 2.2", a part-number specs question; delete test rows.

## 12/11 10:18 AM - Specs and typo fix DEPLOYED and tested live (site 3f72b15, Worker 19d12ad2-406f-453f-b24f-a8edfe395528)
- Site a319264 live 9:42 AM (Pages run 48816507563). PC chat-worker.js backed up to chat-worker.before-specs-typos-20261211.bak (md5 9162950...), replaced (md5 29ae73fb...), deployed 9:59 AM with 1-put-chat-online.cmd.
- First live servo test said it couldn't read the 170SBL page: our Shift4Shop product pages took 3 to 12 seconds to load (measured 2.9s to 11.8s; 170SBL 4.2-11.8s), over the 6s limit. Fix 3f72b15 (same approved change): wait up to 12s (SPEC_WAIT) and show "Reading the product page for ..." while a specs search runs. Pages run 48820573962.
- Live after the fix: Dec 10 servo question listed every spec exactly as our page shows it (4.8V-7.4V, 0.09/0.08 sec, 458/535 oz-in, 25T, 72g, 40x20x37.8mm, 1520us/333Hz), plus the 2S note. "will the 170SBL run on 2S in my buggy?": not straight off the battery, BEC at or below 7.4V, offered to check the ESC. "specs on HW30113400? BEC output": switch mode BEC, 12A max, 6V or 7.4V, matching the page.
- Typos live: "ET4B 2.2" -> "Tekno RC ET48 2.2 (1/8 truggy)", no assuming/correct-me; "eb2.2" -> EB48 2.2 (1/8 buggy) parts; "E48 2.2" -> asks truggy or buggy; "mt48" -> MT48 2.0 front arms TKR9616.
- Test rows 143-157 deleted from chat_log (part of the plan Pete OK'd).


## 12/15 11:47 AM - Team sponsorship answers (Pete: "lets get the new team sponsorship info on the website in the bot")
- Why: on 12/14 a customer asked "sponsor applications" and the bot only said to contact us (log row 166).
- Site 39afd67: new topic `sponsorship` (chip "Team sponsorship") built from /team-sponsorship.html; link key `sponsorship`. Says "open until Tuesday, December 22, 2026" only between 12/1 and 12/22 (Central), otherwise "closed right now, opens at the end of every year". UPDATE `window` in the topic each year when the page changes.
- Worker: store_policy lists topic sponsorship; rule to always give the how-to-apply details; [[link: sponsorship]] key. PC chat-worker.js backed up to chat-worker.before-sponsorship-20261215.bak (md5 29ae73fb...), replaced (md5 29074518...), deployed 11:47 AM with 1-put-chat-online.cmd, Version ba8adc64-3a39-4540-93fa-17b601f4d5ac.
- Tests: chat 351, worker 83, stats 67, engine and prefix pass. Live check: "sponsor applications" gives the quick answer; a long question (age limit) went to the AI, which used store_policy and said no age limit is published, gave the deadline and how to apply. Test rows 167-168 deleted.

## 12/18 9:46 AM - No confirmation email answers (Pete reviewed log row 170 and said "yeah")
- Worker rule: no confirmation email -> spam/junk and Gmail Promotions, order number is on the Thank You page right after checkout (checked: checkout-step4 template shows "Order [invoicenum]"), use it in Look up my order, otherwise call/email and we find it by name; if they typed their email, say we can't look up by email alone and never repeat it back.
- PC chat-worker.js backed up to chat-worker.before-confirm-email-20261218.bak (md5 29074518...), replaced (md5 145d3a87...), deployed 9:46 AM, Version 748a597b-4228-4a13-8b27-b52666bc3221. (1-put-chat-online.cmd mtime bumped so it shows at the top in Explorer.)
- Tests: worker 84, chat 351, stats 67. Live check with a made-up email: the answer said it can't look up by email alone, did not repeat the address, gave the Thank You page, spam/Promotions and call steps. Test rows 171-172 deleted.

## 12/25 12:42 PM - Phone holidays in the chat, and "no answer" in Chat Stats (Pete: "All correct u make the update and deploy")
- Drafts came from another session; reviewed here, corrected, then built and deployed here.
- Closed days (Pete confirmed): New Year's Day, Memorial Day, July 4th, Labor Day, Thanksgiving, Christmas Day. site/frc-chat.js: CFG.closedDays (fixed dates) + movingHoliday() (the other three, by rule), so nothing to update each year. Header, hours answer and store_policy all use it, and the hours answer names a closed day up to 7 days ahead. If a holiday falls on a weekend, the observed Monday is NOT treated as closed (July 4, 2027 is a Sunday) unless Pete says so.
- Worker: hours line lists the closed days; the AI must call store_policy (contact) before saying we are open now, today or tomorrow; it mentions closed days only when asked about hours or calling.
- Live: site 51204ff; PC chat-worker.js backed up to chat-worker.before-holidays-20261225.bak (md5 145d3a87...), replaced (md5 7700d0b0...), deployed 12:42 PM, Version 08065f38-f105-4b71-8662-a2a95280c3e4.
- Hub (separate folder on the PC, one-time OK from Pete): Chat Stats labels a question with no saved answer. Deployed 12:44 PM, Version 2de17189-fcc7-457f-a732-1c33e5734774; see the hub's docs/HANDOFF.md.
- Tests: chat 370, worker 85, stats 67, engine and prefix pass. Live: "are you open on new years day" (quick answer) and a long "can I call right now or tomorrow" question (AI) both right on Christmas Day. Test rows 180-181 deleted.

## 12/26 3:22 PM - Sale end date, and no other-brand parts for cars we have no list for (Pete: "yes")
- Why: log row 193 ("when does the holiday sale end?") got "I don't have an end date"; row 183 (Team Corally Syncro 4 standoffs) listed five Tekno standoffs as a guess. The second came from kit_parts' own advice text ("Use search_parts and the manual-check sentence").
- Site 8e8f2ee: new topic `sale`; CFG.saleDetails holds each sale's last day and discounts (holiday: 2026-12-31, 15% excl. kits and electronics, 10% most kits and electronics, copied from the home page). The date and discounts stop at midnight Central after the last day. EACH NEW SALE NEEDS ITS LINE in saleDetails, keyed by skin (blackfriday, cybermonday, holiday); without one the chat says it has no end date. NO_LIST text now goes with kit_parts (no_parts_list) and search_parts when the car is unknown.
- Worker: rules for sale dates and for cars we have no parts list for (exceptions: product named for that car, universal items). PC chat-worker.js backed up to chat-worker.before-sale-end-20261226.bak (md5 7700d0b0...), replaced (md5 605c413d...), deployed 3:22 PM, Version c04fb7f1-57b4-44f3-a53d-c499a1d35f16.
- Tests: chat 399, worker 86, stats 67, engine and prefix pass. Live: sale end (quick answer), January 2 order (AI), Corally standoffs (no Tekno parts), MT48 2.0 front arms (still TKR9616). Test rows 194-199 deleted.

## 12/30 12:41 PM - New Year's Sale in the chat, tied to the New Year look (Pete: "OK to publish with -30. Pete approves.")
- Why: the New Year's Sale runs January 1 to 10, 2027, and the chat had no line for it. Pete's rules: say nothing about it, instant or AI, until the New Year look is up, and keep "10% off most kits and electronics".
- Site efc90f2 (site/frc-chat.js and new test/chat-newyear.test.js only): `newyear` line in CFG.saleDetails. New Year look before midnight Central on Dec 31: Holiday through December 31, then New Year's "starts January 1". Dates and discounts stop at midnight after January 10. EACH NEW SALE STILL NEEDS ITS LINE in saleDetails.
- `namesEarlySale` swaps any AI answer that names a New Year's sale before the look is up for the ready sale answer, and holds the text back while it streams. store_policy tells the AI it has no details on any later sale, so it must not guess or promise either way.
- Sale questions by name get the quick answer. Military, gift card, Canada and engine questions keep their own answer: the sale topic has a -30 key for those words (its top score is 30; -12 was too small).
- Worker not changed (still Version c04fb7f1-57b4-44f3-a53d-c499a1d35f16).
- Tests: chat 399, New Year 89, worker 86 pass. Live in the private preview: end date, discounts and coupons (quick answers and AI) say Holiday through December 31, New Year's from January 1 to 10, codes paused. Live on the normal site: "will there be a sale after December 31?" (AI) says it has no details on a later sale, with no New Year's mention and no promise. Test rows 210-219 deleted, preview turned off.
- To check after the switch, January 1 at 12:45 AM: "when does the sale end?" (January 10) and "military discount during new years sale" (military answer).
- Undo: revert commit efc90f2.

## 1/1/2027 12:31 AM - Race Cash in the chat (Pete: "Yes")
- Why: the chat had nothing on Race Cash. Facts come from /race-cash-rewards.html and /Race-Cash-Rewards_df_36.html (read live Jan 1). UPDATE RC_NOTE and the five topics in site/frc-chat.js whenever those rules change.
- Site 88b1c7a plus the follow-up commit (site/frc-chat.js): topics racecash (overview), racecashbal, racecashuse, racecashend (expiry and returns), racecashrules (who earns, how much); all give the AI the full rules in wording_note. "Race Cash rewards" added to the topics list. Race Cash keys score 45 to 55, above the sale topic's top of 30.
- A Race Cash code typed in the chat (RC + 10 letters and numbers, no 0/1/I/O) is hidden before it is shown, saved or sent. The chat cannot see balances: it points to the My Race Cash form.
- Worker: store_policy topic racecash, link keys racecash and racecashterms. PC chat-worker.js backed up to chat-worker.before-race-cash-20270101.bak (md5 605c413d...), replaced (md5 564a05d6...), deployed 12:31 AM, Version e322a1f9-9a1f-42bd-917e-f454b03edc30.
- OPEN: "works with our monthly coupons" is on the live page and in the chat, but the real test is still to do when coupons come back (Jan 11). If it fails, change both.
- Tests: new test/chat-racecash.test.js; all suites pass. Live: quick answers, a made-up code (hidden, not in the log), and four long questions to the AI all right. Also checked on the New Year look: sale ends January 10, military question gets the military answer. Test rows 222-228 deleted.
- Undo: put the .bak back and run 1-put-chat-online.cmd; revert the two site commits.

## 1/1/2027 12:44 to 1:03 AM - Military and team accounts, and free shipping yes or no (Pete: "1 yes, 2 yes u do it")
- Why: the AI told a military customer about the sale as if it applied. Rule from Pete: military and team driver accounts get their group price instead of sale discounts and coupons, and pay shipping on every order, even over $100. Never say how the group price is worked out.
- Site 48c9822: GROUP_PRICE in the military answer and a new `teamprice` topic (team drivers asking about discounts, coupons or shipping; asking how to become one still goes to sponsorship), a line in the shipping answer, GROUP_NOTE with every sale_now.
- Found while testing: for "$150 going to Ohio, is shipping free?" the everyday model said "not free" and then "qualifies" in about half or more of the answers. Rewording did not help. Site e68f08f: freeShipCheck() works out yes or no from the customer's own question (amount, place, military or team anywhere in the chat) and store_policy returns it as is_shipping_free. $100 to $119 gets no promise (the cart decides). Site cf89a0e: the AI is told to keep "most" in "most kits and electronics".
- Worker: general rule for group accounts, free shipping examples. PC backup chat-worker.before-military-20270101.bak (md5 564a05d6...), now md5 e9511bba..., deployed 12:50 AM, Version f276c352-4724-4c88-914e-7586d9ffd5d4 (an in-between version ed92540f was live 12:44 to 12:50).
- Tests: new test/chat-military.test.js (39); chat 421, New Year 89, Race Cash 69, worker 88 pass. Live: $150 to Ohio asked 10 times, 10 yes; $60 and $80 no; military and team driver: no sale, no free shipping, no Race Cash. One of the last 6 answers still dropped the word "most". All test rows deleted (233 to 318).
- Undo: put the .bak back and run 1-put-chat-online.cmd; git revert cf89a0e e68f08f 48c9822. Do not revert efc90f2 while the New Year's Sale is on.
- Note: testing from one address is limited to 40 AI calls an hour (PER_IP_HOURLY).
