Fierce RC chat brain (Cloudflare Worker "frc-chat")

1-put-chat-online.cmd   Puts the chat brain online. Run it again any time a .js file in this folder changes.
2-add-ai-key.cmd        Saves your Anthropic API key inside Cloudflare. Run once, after step 1.
3-add-stats-key.cmd     Makes the private key for your Chat Stats page and saves it inside Cloudflare. Run once, after step 1.
                        Run it again any time to change the key.

Chat Stats page: https://frc-chat.pete-2fb.workers.dev/stats  (asks for the stats key)

Files: chat-worker.js (the brain), chat-stats.js (the log and the numbers), chat-stats-page.js (the stats page),
stats-key-helper.cjs (used by file 3).

No key is ever stored in this folder. Feedback and the chat log are saved in the Cloudflare D1 database "frc-chat".
This folder is separate from the hub. It only borrows the hub's copy of the wrangler tool.
