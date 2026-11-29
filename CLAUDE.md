# Bolke Order — CLAUDE.md

## What this app does
A voice-first order-taking PWA for kirana shop owners in India.
Owner speaks the order in Hindi, Bengali, Tamil or 8 other languages.
App parses it, shows a card list (the parchi), and lets owner send it
on WhatsApp or print it.

Full idea: @docs/IDEA.md
Full spec: @SPEC.md

## Commands
- npm run dev        → start dev server
- npm test           → run unit tests
- npm run build      → production build
- npm run e2e        → Playwright end-to-end tests

## Rules Claude must follow
- TypeScript strict mode. Zero `any`.
- All UI text in src/i18n/<lang>.json. Never hard-code strings.
- API keys live only in server functions (/api). Never in src/. Never committed.
- Speech access only through src/speech/speech.ts. Never call Web Speech API directly.
- Parser lives in src/parser/parser.ts. All changes need a test in tests/utterances/.
- After each milestone: run tests, run build, then commit.
- One feature per session. Use /clear between milestones.
- When resolve flags unclear_quantity, M3 must ask the owner for the quantity before accepting quantityFor's default. Never auto-use the default on a flagged item.

## Latency (voice UX — hard requirement)
- Perceived latency near-zero: stream STT so the transcript appears while the
  owner speaks (Sarvam streaming/WebSocket). No record-then-upload.
- Keep the LLM prompt small; cache the static catalogue (Groq prompt caching).
  Only the utterance is fresh input.
- Pre-warm the parse function when the mic opens (avoid cold starts).
- All non-network work (lookup, resolve, totals, parchi) stays on-device.
- Log wall-clock latency per parse; measure, don't guess.

## Deferred decisions (set when M3 was approved)
- Before M4: plan how a typed or spoken "remove" / quantity-change command finds
  the right line on the parchi. M3 only shows a notice for these.
- In M8: revisit persisting open parchis across page reloads. M3 does not keep
  them.

- M6 matches saved customers by typed search only. A spoken name or pehchaan is
  deferred: it needs routing around the parser while a customer question is
  pending, handling of extra words such as "wale", and matching across scripts
  (searchCustomers matches only the script that was saved). It can reuse
  searchCustomers, and must never pick a customer by itself.

- M6 has no edit or delete for saved customers.

- M4 speech-to-text is batch (record, then upload), a temporary exception to the
  streaming rule under Latency. Streaming STT is a later latency optimization: add
  it behind the same interface in src/speech/speech.ts. It also needs a WebSocket
  upgrade handler on the Node server (server/serve.ts).

- Parser can't classify context-dependent intents standalone: "answer" (needs a
  pending question) and send_whatsapp (needs a ready parchi) return "unknown".
  Solve via app state in M4/M5 (pass context to the parser, or route by state);
  buttons cover them meanwhile. Do NOT add prompt rules for these.