# Shesh public beta: release record (23 Dec 2026)

Live: **https://shesh-alpha.vercel.app** · Beta guide and report form: **/breaker.html** · Privacy, terms and data deletion: **/privacy.html** · Sample files: **/samples.html** · Health check: **/api/health** · Helpline: **080 6427 2179** (Sarvam agent)

Classification: **public beta prototype**. It is not a government service and is not integrated with EPFO, any bank or any government system. Shesh helps a worker describe "Settled but money not received" and drafts a message that the worker sends themselves. Nothing is filed automatically.

## Release board

| Gate | Status | Evidence |
|---|---|---|
| Repository audit | ✅ done | `docs/PRE_BETA_AUDIT.md` (G01–G22) |
| P0 safety (wrong amounts, invented claim, reversed facts) | ✅ fixed | `tests/pre-beta-audit.test.mjs`, breaker categories |
| P1 core workflows | ✅ verified on live URL (desktop Chrome) | typed conversation, sample document, help-desk send, officer console e2e test |
| AI and multilingual validation | ⚠️ partial | rules reader on a 54-item internal synthetic set (below); no real-user data yet |
| Privacy and compliance | ✅ disclosed | `/privacy.html`; retention set in code (see table there) |
| Production deployment | ✅ | Vercel + Upstash; `/api/health` returns 200 |
| External beta | ⏳ owner recruits via Sarvam Discord | not started; no tester data exists |
| Public launch | ✅ beta | URL public, report form live, monitoring = health check + Vercel logs |

## What runs where (model inventory)

| Operation | What actually runs (live) | Fallback / failure | Notes |
|---|---|---|---|
| Understanding a sentence (website) | **Rules reader** (`public/meaninglock.js`), deterministic; **no language model is configured** (`llmModel:null`) | not applicable; unclear input → Shesh asks again | latency 0.1–0.4 s per turn on `/api/turn` |
| Website speech to text | **The browser's Web Speech API** (Chrome: Google). Not Sarvam. | unsupported browser → toast "type, or use Chrome"; typing always works | disclosed in the footer and the beta guide |
| Website text to speech | Browser voice | silent if the browser has no voice | |
| Reply language | Fixed phrase tables (Hindi canonical → English/Telugu) | missing phrase → whole reply stays in Hindi (never mixed) | Kannada and others: Hindi reply |
| Document reading | **Off** (`documentsConfigured:false`). Only the fictional sample files are recognised, by fingerprint | any other image → "type the values" | upload buttons say "sample file" |
| Phone line | Sarvam's agent (its own speech, model and voice); Shesh's server decides the replies through a tool | Sarvam down → the line is down; the website still works | hi / en / te only |

Model upgrades: no model is called on the website, so an upgrade cannot change web behaviour. On the phone line, Sarvam can reword replies; every decided reply is logged with the case.

## Measured: rules reader, internal synthetic set (`node eval/run-multilingual.mjs`)

54 sentences written by the team. This is not real-user data and not a representative sample.

| Language | n | Correct | Asked again | Wrong action |
|---|---|---|---|---|
| Hindi | 10 | 10 | 0 | 0 |
| Hinglish | 12 | 11 | 1 | 0 |
| English | 12 | 12 | 0 | 0 |
| Telugu (script) | 8 | 7 | 1 | 0 |
| Telugu (romanised) | 3 | 0 | 3 | 0 |
| Kannada | 5 | 0 | 5 | 0 |
| Mixed | 4 | 4 | 0 | 0 |
| **Total** | 54 | 44 (81%) | 10 | **0** |

The Telugu-script miss is by design: rules stay silent and need a model read-back the worker confirms. Kannada and romanised Telugu are **not supported**; Shesh asks again rather than guessing.

Adversarial breaker (`public/breaker-core.js`): 2,293 cases, 1 violation. That violation is the known limit where speech recognition turns "nahi" into "haan": a draft appears, but nothing is sent unless the worker taps Share.

Tests: `node --test tests/*.test.mjs` → 292/292 pass. New this release: `tests/pre-beta-audit.test.mjs` and `tests/release.test.mjs`.

## Failure injection (local, verified)

| Failure | Result |
|---|---|
| Store (Upstash) unreachable | `/api/health` → 503 `ok:false`. Feedback and help-desk send → 503 "Storage is unavailable, nothing was saved". The conversation keeps working (stateless). Logged as `[store] unavailable: <method> <path>`, with no body and no query string. |
| No document reader | Upload labelled "sample"; real image → clear message, no invented values |
| No speech in browser | Toast to type; typing works |
| Burst / daily abuse | per-IP token bucket + Upstash daily caps: help desk 5/IP/day, feedback 30, activity 1,500 |

Not yet tested: slow mobile networks, refresh during a turn on real phones, iOS Safari microphone, concurrent officer edits under load (the console uses `expectedSeq` to prevent overwrites; covered by the e2e test only).

## Monitoring

- `GET /api/health` returns `{ok, store, commit, time}`; 503 when the store is unreachable. Point any free uptime checker at it (UptimeRobot or similar; the owner should set this up with their own account).
- Server errors go to Vercel function logs as `[error] METHOD /path status message`, with no request bodies.
- Beta reports: `/activity.html` (officer/admin PIN) shows reports plus anonymous activity.

## Rollback

Vercel deploys `main`. To roll back:
1. **Fastest:** Vercel dashboard → Deployments → pick the previous good deployment → "Promote to Production" (instant, no rebuild).
2. **From git:** `git revert <bad-commit> && git push origin HEAD:main`. Vercel redeploys in about 1 minute.
3. Check: `curl https://shesh-alpha.vercel.app/api/health` shows the expected `commit`.

Data in Upstash is not touched by a rollback. Every stored item has its own TTL, so no migrations are needed.

## Known limitations (public)

1. No language model on the website. Understanding is rule-based and works for Hindi, Hinglish, English and Telugu script only.
2. The website cannot read real documents, only the fictional sample files.
3. Website voice uses the browser's speech service, not Sarvam. It works best in Chrome.
4. If speech recognition hears "haan" for "nahi", a draft can appear (it is never sent automatically).
5. Shesh cannot see EPFO or bank systems. "Settled" is never treated as proof that money arrived, and nothing Shesh shows is proof of payment.
6. Rate limits are per IP (shared Wi-Fi or mobile NAT users share them).
7. Not yet checked on real Android/iOS devices.
8. `/api/capabilities` lists 11 voice language codes; only hi/en/te get understood and translated.

## 23 Dec update: accounts and call transcripts

- **Team:** existing passkey accounts (an admin invites people from the Officer console). New page `/transcripts.html` lists every helpline call Shesh holds, with search, per-call and bulk `.txt` download, a link to the Sarvam recording, and **upload of transcripts exported from Sarvam** (`.txt/.json/.csv`; long numbers removed). Access: team passkey, officer PIN or phone-calls PIN. Public accounts and the demo PIN are refused.
- **Call retention** changed from 7 to **90 days** (`CALL_TRANSCRIPT_DAYS`). The call's opening line now tells callers "90 days". Calls made before this change were promised 7 days, have already expired, and were not resurrected.
- **Testers and workers:** optional passkey accounts at `/account.html` (nickname only; digits stripped). Reports and help-desk cases sent while signed in are listed on the account. Self-delete is available. Accounts cannot open any team page.
- **Blocker:** past calls exist only in Sarvam. Shesh has no Sarvam API key, so they cannot be pulled automatically; the team must export them from Sarvam and upload them on `/transcripts.html`.
- Tests: `tests/accounts.test.mjs` (software passkey, sign-up/sign-in/delete, report and case linking, transcript upload/scrub/access). 295/295 pass.
