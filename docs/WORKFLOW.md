# How Shesh works, end to end

Every box below names the file that does it. GitHub renders the diagrams (Mermaid). Line numbers drift; names do not.

1. [The whole system](#1-the-whole-system)
2. [One spoken turn on the web](#2-one-spoken-turn-on-the-web)
3. [What `turn()` checks, in order](#3-what-turn-checks-in-order)
4. [MeaningLock: the conversation's states](#4-meaninglock-the-conversations-states)
5. [After the message: checks, case, ladder](#5-after-the-message-checks-case-ladder)
6. [Documents and passbooks](#6-documents-and-passbooks)
7. [Replies in Hindi, English and Telugu](#7-replies-in-hindi-english-and-telugu)
8. [The phone call](#8-the-phone-call)
9. [The officer console and the callback](#9-the-officer-console-and-the-callback)
10. [When something fails](#10-when-something-fails)
11. [How it is tested](#11-how-it-is-tested)

---

## 1. The whole system

```mermaid
flowchart LR
  subgraph People
    W[Worker: browser or phone]
    H[Help desk / helper]
    O[EPFO officer]
  end
  subgraph Channels
    WEB["Case desk<br/>index.html (web/)"]
    CALL["Phone call<br/>channels/call.mjs (Twilio)"]
    WA["WhatsApp<br/>channels/whatsapp.mjs"]
    AUTH["Officer console<br/>authority.html"]
  end
  subgraph Engine["Engine: public/*.js, the same code in every channel"]
    CONV["conversation.js<br/>turn()"]
    ML["meaninglock.js<br/>rules reader + states"]
    REC["reconcile.js<br/>PassbookMatch, two ledgers"]
    DIAG["diagnose.js<br/>bank mergers, name match"]
    CASE["casefile.js<br/>case ladder"]
    RES["resolution.js<br/>events → six checks"]
    I18N["reply-i18n.js<br/>checked EN/TE lines"]
    GATE["speech-text.js<br/>gateTranslate, sameFacts"]
  end
  subgraph Server["server.mjs (Node, no dependencies)"]
    API["/api/transcribe · /api/speak · /api/turn<br/>/api/read-* · /api/cases/* · /api/call/*"]
    LIM["rate limit per IP<br/>+ daily budget"]
    STORE["channels/store.mjs<br/>AES-GCM, salted phone hash"]
    LEDGER["channels/ledger.mjs<br/>hash-chained case events"]
  end
  subgraph Mac["Providers on the Mac (no cloud)"]
    ASR["VAANI SraVaani<br/>speech → text :8766"]
    TTS["VAANI DhVaani<br/>text → speech :8765<br/>+ sentence cache"]
    OCR["Tesseract<br/>providers/ocr.mjs"]
  end
  W --> WEB & CALL & WA
  H --> WEB
  O --> AUTH
  WEB -->|engine runs in the browser| CONV
  CALL & WA -->|engine runs on the server| CONV
  CONV --> ML & REC & DIAG & CASE
  CONV --> GATE --> I18N
  WEB & CALL & WA & AUTH --> LIM --> API
  API --> ASR & TTS & OCR
  API --> STORE & LEDGER
  AUTH --> RES
  LEDGER --> RES
  TUN["Cloudflare tunnel<br/>public link"] --> Server
```

- **Where it runs.** The Mac service (`tools/vaani-local.sh`, launchd `com.shesh.vaani`) starts VAANI listening and speaking, the server and the tunnel, keeps the Mac awake, warms both models, pings the speech model every 2 minutes so it never goes cold, and restarts everything if one part stops. The backup at shesh-alpha.vercel.app runs the same engine with the browser's own voice and no photo reading.
- **What is never stored:** UAN, Aadhaar, OTP, passwords, account numbers (`redact.js` removes them before anything else sees the text), call recordings (deleted right after transcription), phone numbers (salted hash only).

## 2. One spoken turn on the web

```mermaid
sequenceDiagram
  autonumber
  participant M as Worker (mic)
  participant V as use-voice.ts
  participant S as server.mjs
  participant A as VAANI listening
  participant E as engine (browser)
  participant T as VAANI speaking
  M->>V: speaks
  V->>V: endpointer: noise floor learned from quiet frames only,<br/>keeps the last 10 frames before speech starts
  V->>S: POST /api/transcribe (8 kHz WAV)
  S->>S: rate limit + daily budget (429 → browser speech)
  S->>A: transcribe
  A-->>S: text (language not named in "auto")
  S->>S: scriptLanguage(text): Telugu / Kannada / Devanagari letters,<br/>English unless ≥25% Hinglish words
  S-->>V: transcript + language
  V->>E: turn(conv, text, {lang, prob})
  E-->>V: replies (Hindi) + effects (draft, case, sheet…)
  V->>E: gateTranslate(reply, replyLang)
  E-->>V: same reply in English/Telugu, or Hindi if no checked line
  loop each sentence
    V->>S: POST /api/speak
    S->>T: speak (cached sentences < 0.2 s)
    T-->>V: audio
    Note over V: no audio in 9 s (first) / 6 s (later)?<br/>the browser speaks that sentence instead
  end
  M-->>V: talking over Shesh stops the audio at once (barge-in)
```

## 3. What `turn()` checks, in order

`public/conversation.js` `turn()`. The first match answers; later checks never see that utterance.

```mermaid
flowchart TD
  IN([utterance]) --> RED{"OTP / password / account number?<br/>redact.js"}
  RED -->|yes| R1["Don't tell me that. Nothing kept."]
  RED -->|no| LANG["Reply language: auto mode, ≥4 words,<br/>not while asking a bank or name"]
  LANG --> LOGIN{"Login trouble or<br/>'where do I get help'?<br/>helpsheet.js"}
  LOGIN -->|yes| R2["Answer + helper sheet,<br/>then repeat the pending question"]
  LOGIN -->|no| PEND{"A question is waiting?<br/>passbook evidence · conflict ·<br/>case action · scope"}
  PEND -->|yes| R3["yes / no handled for that question only"]
  PEND -->|no| NOM{"Nominee planning on?"}
  NOM -->|yes| R4["relations only, never names;<br/>equal shares? minors?"]
  NOM -->|no| DIAG{"Asking bank or names?"}
  DIAG -->|yes| R5["bank merger check · name match"]
  DIAG -->|no| CASEQ{"A case is open and this is a<br/>case command? (next step, filed,<br/>UTR, sheet, RTI, HR, share)"}
  CASEQ -->|yes| R6["case diary updated after a yes"]
  CASEQ -->|no| SCOPE{"First story: is this the problem<br/>Shesh handles? scope.js"}
  SCOPE -->|other problem| R7["Say what Shesh can't do,<br/>and who can"]
  SCOPE -->|in scope| READ["Rules reader (always)<br/>+ model reader if one is set (VAANI: none)"]
  READ --> AGREE{"Both readings lead to<br/>the same action?"}
  AGREE -->|no| R8["Ask one question"]
  AGREE -->|yes| CONFLICT{"Contradicts the worker's<br/>own passbook?"}
  CONFLICT -->|yes| R9["Ask: the passbook shows otherwise"]
  CONFLICT -->|no| STEP["MeaningLock stepSession()"]
```

## 4. MeaningLock: the conversation's states

`public/meaninglock.js`. Every arrow that records a fact or creates a message needs the worker's yes; "not received" and "all of it came" are always read back first.

```mermaid
stateDiagram-v2
  [*] --> welcome
  welcome --> evidence: screenshot read
  welcome --> problem: just talk
  evidence --> problem: "haan, sahi hai"
  evidence --> evidence_edit: "no, wrong"
  evidence_edit --> problem: corrected by voice
  problem --> problem_confirm: "money did not come" (read back, critical negation)
  problem --> problem: unclear → ask again
  problem_confirm --> source: yes
  problem_confirm --> problem: "no / wait, that's wrong"
  source --> consent: "no payment came"
  source --> amount: "it was PF"
  source --> consent: "it was salary" / "don't know"
  amount --> full_confirm: "all of it came"
  amount --> consent: some amount / don't know
  full_confirm --> summary: yes, no complaint (avoids a false one)
  full_confirm --> amount: no
  consent --> review: "haan, bana do" → message drafted
  consent --> summary: no
  review --> review: read it out · English · shorter · change
  review --> summary: don't send
  summary --> consent: reopen the message
```

## 5. After the message: checks, case, ladder

```mermaid
flowchart LR
  D["Message drafted<br/>(review)"] --> B["Which bank?<br/>diagnose.js: merged banks<br/>(e.g. Syndicate → Canara)"]
  B --> N["Name in the bank vs in EPFO<br/>initials, short forms, scripts"]
  N --> C["Case opens: casefile.js<br/>ID SH-yymmdd-XXXX"]
  C --> L1["1 · Fix bank / name first<br/>(if a check failed)"]
  L1 --> L2["2 · Send on EPFiGMS<br/>tell Shesh the registration no."]
  L2 --> L3["3 · No useful reply by the date?<br/>reminder + 14470"]
  L3 --> L4["4 · RTI draft"]
  L4 --> L5["5 · CPGRAMS"]
  C -.->|"UTR mila …"| U["UTR saved after a yes"]
  C -.->|"14470 ne bola …"| DI["diary note"]
  C -.->|"sheet / parcha"| SH["helper sheet: portal steps,<br/>which message goes where"]
  C -.->|"HR"| HR["message to HR"]
```

## 6. Documents and passbooks

```mermaid
flowchart TD
  P["Photo or sample button"] --> R{"Server can read photos?<br/>/api/capabilities"}
  R -->|"yes (Mac: Tesseract)"| OCR["/api/read-document · read-statement · read-epfo<br/>OCR + rules → fields"]
  R -->|"no (Vercel backup)"| SMP["sample values, labelled<br/>'no document reader on this server'"]
  OCR & SMP --> RB["read back: amount, dates, status<br/>worker confirms by voice"]
  RB --> PM["PassbookMatch (reconcile.js)<br/>salary = monthly pattern,<br/>PF = after settlement, amount and sender"]
  PM -->|look-alike credit| Q["'Probably PF: confirm with your bank'<br/>never 'found'"]
  PM -->|nothing after settlement| NF["No PF credit: the complaint says so"]
  RB --> TL["Two ledgers: EPFO passbook payouts<br/>vs bank credits"]
  TL --> V2["each payout ✓ arrived / ✕ not in account"]
```

## 7. Replies in Hindi, English and Telugu

```mermaid
flowchart TD
  H["Reply written in Hindi<br/>(the only wording that is reviewed)"] --> RL{"replyLang"}
  RL -->|hi-IN| OUT["speak Hindi"]
  RL -->|en-IN / te-IN| PH{"whole reply is a<br/>read-back phrase?"}
  PH -->|yes| OUT2["checked phrase"]
  PH -->|no| FX["fixedReply(): split into sentences;<br/>lift out amounts, dates, names, IDs,<br/>months, relations; look up each template<br/>(reply-i18n-data.js, 253 lines × 2)"]
  FX -->|every sentence found| SF{"sameFacts(): every number,<br/>date and ID unchanged?"}
  SF -->|yes| OUT3["speak English / Telugu,<br/>Hindi shown underneath"]
  FX -->|a sentence missing| LT{"live translation?"}
  SF -->|no| LT
  LT -->|"VAANI / browser: none"| HI["speak Hindi, say so on screen"]
```

- `node tools/reply-phrases.mjs 8000 7` walks thousands of random conversations and lists any sentence without an English or Telugu line. Today: 0 missing. The test suite runs it on every push.
- The Telugu lines are not yet reviewed by a native speaker.

## 8. The phone call

**The real helpline: 080 6427 2179 (Sarvam voice agent).** Sarvam answers, hears and speaks; Shesh decides.

```mermaid
sequenceDiagram
  participant C as Caller (any phone)
  participant S as Sarvam agent (ASR · model · voice)
  participant T as Shesh /api/sarvam/turn
  S->>C: greeting = Shesh's consent line (Sarvam keeps recording, transcript, summary)
  C->>S: "हाँ" / problem in own words
  S->>T: shesh_turn {interaction_id, utterance} + Bearer token
  T->>T: consent? → turn() → MeaningLock → gateTranslate (checked lines)
  T-->>S: {say, language, end_call}
  S->>C: says `say` word for word (instructed, temperature "Compliant")
  C->>S: "बंद करो"
  S->>T: shesh_turn
  T-->>S: end_call: true → Sarvam hangs up
```

Fails safe: no token or wrong token → 404/401, the agent says only "एक पल, फिर से बोलिए।"; state per call expires after
7 days (help desk follow-up; "मेरा डेटा हटाओ" erases it); 60 turns at most; a dropped call continues when the
same caller dials again within 48 hours. The tool lives on Vercel (`https://shesh-alpha.vercel.app/api/sarvam/turn`, a fixed address);
call state is kept in Upstash Redis so every Vercel instance sees the same call (docs/CALLS.md).

**The Twilio console call** (`/call.html`, help desk only):
`channels/call.mjs` behind Twilio (`/api/call/*`). The Exotel version is on branch `uniform-ui`, not merged and not tried on a real phone.

```mermaid
stateDiagram-v2
  [*] --> ringing: help desk starts the call (PIN, allowed list, daily cap) / inbound
  ringing --> consent: "press 1 to continue"
  consent --> [*]: anything but 1 → nothing kept
  consent --> talking: 1
  talking --> talking: recording → transcribe → turn() → speak<br/>(recording deleted whatever happens)
  talking --> talking: silence → ask again (max 2)
  talking --> no_answer: 3rd silence → "the help desk will call back"
  talking --> stopped: "band karo"
  talking --> filing: message ready → fill the complaint form by voice<br/>(field by field, keypad 1/2 for yes/no)
  filing --> done: filed → case for the officer, number read out
  done --> [*]
```

## 9. The officer console and the callback

`authority.html` + `channels/cases.mjs` + `public/resolution.js`. A case is a list of events; its status is computed, never stored.

```mermaid
flowchart TD
  IN["intake · meaning_confirmed · consent · submitted<br/>(Shesh)"] --> ACK["accepted → identity_verified →<br/>action_recorded / info_requested<br/>(officer only)"]
  ACK --> RESO["resolution_returned<br/>(officer picks a kind)"]
  RESO --> FIT{"Does the kind fit the problem?<br/>FITS table"}
  FIT -->|no| MIS["'closed, but does not address the problem'"]
  FIT -->|yes| CBM["callback_message: Credited on [date] ·<br/>Re-sent, N working days · Need one detail<br/>(fixed choices, never free text)"]
  CBM --> CB["Callback call: Shesh asks<br/>'has the money arrived?' and reads the answer back"]
  CB --> SIX{"Six checks (predicates)<br/>I identity · M meaning · A consent ·<br/>G resolution fits · V independent proof · U citizen confirms"}
  SIX -->|all true| CLOSED["Resolved and verified"]
  SIX -->|"citizen says no"| DISP["Disputed: back with the authority"]
  SIX -->|"unknown"| OPEN["stays open; console lists what is missing"]
```

Every event is appended to a hash chain (`channels/ledger.mjs`): editing an old event breaks every hash after it.

## 10. When something fails

| What fails | What the worker gets | Where |
|---|---|---|
| Speech model slow on first use | warmed at start; pinged every 2 min | `tools/vaani-local.sh` |
| A sentence's audio doesn't come in 9 s / 6 s | the browser speaks that sentence; the rest still use VAANI | `web/lib/shesh/use-voice.ts` |
| Too many requests from one address | limits sized for a shared campus Wi-Fi on VAANI (burst of 400, 8 per second, 20,000 a day per IP). A burst past them: "wait a few seconds" and the mic asks again. The day's budget used up: browser speech | `server.mjs` `allow()`, `withinDailyBudget()` |
| Speech service down (VAANI not reachable, daily budget used up) | `providerDown: true` → browser speech + rules reader for the rest of the visit | `providers/vaani.mjs`, `server.mjs`, `web/lib/shesh/api.ts` |
| No checked English/Telugu line | Hindi, with a note on screen | `speech-text.js` `gateTranslate` |
| Photo unreadable | "send a clearer photo"; nothing guessed | `conversation.js` |
| Silence on a call | asked again twice, then "the help desk will call back" | `channels/call.mjs` |
| Mac link down | the Vercel backup: same engine, browser voice | `vercel.json` |
| Two readers disagree / a claim contradicts the passbook | one question, never a guess | `conversation.js`, `meaninglock.js` |

## 11. How it is tested

- `npm test`: 250 tests, including whole conversations in Hindi, English and Telugu with no translation service, every English and Telugu shortcut chip in the state it is shown, and the phone call with a fake Twilio.
- `npm run breaker`: 2,269 attacks where the model lies, is injected or returns garbage; the only failure is one documented known limit (a recognition error that flips "nahi" in both readers). Also live at `/breaker.html`.
- `node tools/reply-phrases.mjs`: no reply sentence without English and Telugu.
- CI runs all three on every push.
