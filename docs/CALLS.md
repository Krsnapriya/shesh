# Shesh on a phone call

A worker who never opens an app can still get Shesh: a help desk (CSC operator, union desk, EPFO facilitation counter)
enters the worker's number, Shesh calls, asks only what it needs, and the case and the helper sheet appear on the desk's screen.
Open it at **/call.html**.

## Two ways to run it

| | Simulated call | Real call |
|---|---|---|
| Needs a phone | No | Yes |
| Needs Twilio | No | Yes (account, a non-Indian number, keys in Vercel) |
| What speaks the caller's lines | A synthetic voice, labelled as such | A real person |
| Audio Shesh hears | The synthetic voice **resampled to 8 kHz mono**, like a phone line | The phone line |
| Who can start it | Anyone (it calls nobody) | Only the help desk: PIN + allowed-numbers list |

Both use the same engine (`public/conversation.js`), the same five fictional callers (`public/personas.js`) and the same voice provider.

## The fictional callers (five; downloads at /samples.html)

| | Ramesh | Lakshmi |
|---|---|---|
| Who | Loom operator, textile mill (factory worker) | Staff nurse, private hospital (healthcare) |
| Language | Hindi | Telugu |
| Record read to them | ₹48,500 · Settled · 10 Nov 2026 | ₹62,300 · Settled But Returned · 18 Nov 2026 |
| What the call finds | A credit of unknown source; Syndicate Bank, now Canara Bank; "R K Yadav" vs "Ramesh Kumar Yadav" | Payment returned, not lost; Andhra Bank, now Union Bank of India; account joint with her father |
| Answers | 8 | 8 |

They answer from Shesh's state (the question waiting, the diagnosis step), not from Shesh's wording, so they answer whatever Shesh asks in whatever order.

## A real call, step by step

1. Help desk enters the number and PIN. The server checks the PIN, the allowed list (`CALL_ALLOWED_NUMBERS`) and the daily cap (`CALL_DAILY_LIMIT`), then asks Twilio to ring the number. **Shesh uses the number once, in that request, and never stores it**; Twilio's own call log keeps it. The desk sees it masked (`+91•••••10`).
2. On pick-up, Shesh says who is calling, that it is a fictional demo, not to say real names or numbers, and that Twilio and the voice provider process the audio. **Only "1" continues**; anything else hangs up and keeps nothing.
3. Shesh reads the record ("आपके रिकॉर्ड में ₹48,500 का क्लेम … क्या यह सही है?") and asks its questions. Each answer is recorded by Twilio, **fetched once, transcribed, and deleted from Twilio**, in a `finally` block, so it is deleted even when transcription fails. If a deletion fails, the desk's screen says so.
4. Numbers, OTPs and passwords said on the call are redacted before they reach the model or the transcript (`public/redact.js`).
5. "बंद करो" / "ఆపండి", said as a short command, ends the call at once ("रहने दो" means "skip this question"). "सुनाओ" reads the complaint text aloud; any sheet Shesh mentions goes to the desk's screen. Silence is asked again twice, then the call ends politely.
6. When the case is open and no question is waiting, Shesh says the case and the helper sheet are on the desk's screen, and hangs up. The desk sees the transcript, the case steps, the complaint text and the helper sheet. The call's state expires after one hour.

Twilio webhooks must carry a valid `X-Twilio-Signature`. Shesh's audio is served from links signed with an HMAC that expire in an hour; there is no open text-to-speech endpoint. If the voice provider is down, Twilio's own Hindi voice reads the Hindi text, so the call never goes silent.

## What the user must set up (Claude does not)

1. A Twilio account; verify your own phone number in the console (a trial account can only call verified numbers, at most five).
2. A **non-Indian** Twilio number as `TWILIO_FROM`. Calls into India from +91 caller IDs fail.
3. In Vercel: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `CALL_PIN`, `CALL_ALLOWED_NUMBERS`, `PUBLIC_ORIGIN`, plus Upstash (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), `SESSION_KEY` and `PHONE_SALT`, because a call's state must survive between Vercel instances.
4. A speech provider: self-hosted VAANI (`tools/vaani-local.sh --tunnel`), or Gemini.

## Limits, stated plainly

- **Not tested on a real phone call yet.** The fake-Twilio tests cover the TwiML, consent, PIN, allowed list, deletion, hang-up and redaction; nothing has rung a real phone.
- **Trial accounts** play a short English notice and ask the person to press a key before Shesh speaks.
- **8 kHz phone audio, measured on VAANI.** SraVaani on 8 kHz audio was measured on FLEURS (hi 9.2% / te 22.6% WER, barely worse than 16 kHz) and every simulated call sends 8 kHz audio through it; a real phone line has not been measured.
- **The simulated callers were measured with a recogniser that echoes the text exactly** (8 answers each). With real recognition a misheard line makes Shesh ask again; the simulator then sends that line as labelled text so it cannot loop.
- **Cost of a simulated call:** on VAANI, none beyond the Mac it runs on (each new sentence of Shesh's voice takes a few seconds to render once, then comes from the cache; `tools/vaani-warm.mjs` renders the fixed lines ahead of time). With Gemini, each call uses about 17 voice lines and 8 transcriptions from that account.
- **Language.** Shesh answers in the language the person on the line is speaking (the engine follows it), so a Hindi speaker on Lakshmi's call hears Hindi.
- **Waits between turns.** Each answer goes recording → transcription → understanding → (Telugu: translation and its number check) → voice. From earlier live timings this is roughly 3–4 s in Hindi and 5–6 s in Telugu, during which the caller hears silence. Not yet measured on a real call; each turn logs its stage times (`call-timing`) so the first real call reports them. Twilio hangs up on a webhook that takes longer than 15 s; Shesh synthesises a reply's chunks in parallel to stay well under that.
- **Cost.** Twilio lists $0.0496 a minute to Indian mobiles (about ₹4); an 8-answer call is roughly 3–4 minutes, plus the voice provider.
- **Indian rules.** Calls must use a non-Indian caller ID; commercial calls need prior consent under TRAI rules. The allowed-numbers list is the demo's consent record; a real service would need proper registration.
- The simulated caller is a synthetic voice. Real speech, accents and line noise will do worse than 8 kHz synthetic audio.
- After the call, the worker gets nothing on their own phone: SMS from Twilio to India needs DLT registration, which this demo does not have.

Sources: [Twilio voice pricing, India](https://www.twilio.com/en-us/voice/pricing/in) · [Twilio trial accounts](https://www.twilio.com/docs/usage/trials) · [Twilio India voice guidelines](https://www.twilio.com/en-us/guidelines/in/voice)

## After the conversation: voice filing, incoming calls

The old two-question handoff is replaced by **voice filing** (`public/filing.js`): Shesh matches the caller to the fictional member's profile with one question (birth year; never a UAN; a match is not identity verification), reads back each field of the complaint form (member, claim, bank account, problem, any amount received), takes the caller's correction when they say no, and files on the simulated grievance portal only after a final yes. Keys 1 and 2 answer every yes/no question. The original notes follow.

### Earlier: handoff to an officer, incoming calls

When the conversation is done, Shesh asks two more questions before hanging up: a read-back of the problem, then
whether to send it to an officer. Only two yeses open a case in the demo authority console; the case number is read
out as its last four characters. Incoming calls (`/api/call/incoming`, Twilio-signed) run the same consent and
handoff, with a per-caller daily limit; the caller's number is never stored. A callback after the officer's
resolution is started by the help desk, which re-enters the number (it was never kept). During yes/no questions the
caller can also press 1 or 2. See [RESOLUTION.md](RESOLUTION.md).

## Sarvam voice agent: calls to Indian numbers on a Sarvam number

Exotel's business KYC was not approved, so Indian calls can also run on **Sarvam Voice Agents** (Samvaad), on a number
rented from Sarvam (Individual KYC is offered). Sarvam runs the whole call: its speech recognition, its language model
and its voice. Shesh's server cannot dictate the words directly, so the agent calls one HTTPS tool on **every caller
turn**, and Shesh's rules decide the reply (`channels/sarvam-agent.mjs`, `POST /api/sarvam/turn`):

- Sarvam's tool settings offer the call's **Interaction ID** but not the transcript, so the agent's model passes the
  caller's last words in an `utterance` field it fills in ("copied exactly as heard"). **It could reword them on the way
  in as well as on the way out**; Shesh's read-back ("मैं सही समझी?") is what catches a wrong understanding.
- Nothing is read or kept before a spoken yes to the consent line, which says plainly that **Sarvam keeps a recording
  and a transcript in India** (Sarvam's docs show no setting to turn recording off).
- Replies are Shesh's: the same rules, read-backs and checked English/Telugu lines as the web. OTPs and account
  numbers are removed before anything else sees them.
- **What this cannot guarantee:** that Sarvam's model passes the caller's words, or says Shesh's text, word for word. Every reply Shesh decided is kept
  for 90 days (`callLog`; 7 days before 23 Dec 2026), so a call can be compared with the transcript in Sarvam's Agent Analytics.
- **Kept 90 days for the help desk** (7 days for calls before 23 Dec 2026). After the caller's yes, Shesh keeps the caller's words (numbers redacted), its own
  replies and the request draft for 7 days; the start line says so, and "मेरा डेटा हटाओ" / "delete my data" erases the
  call (and any call it continued) and hangs up. Officer console → **Phone calls** shows each call: status (live, case
  ready, ended by the caller, dropped mid-conversation, continued later), the case and first step, the draft to file
  with the caller, and the transcript as Shesh heard it. Real callers' words, so the tab needs its own
  `PHONE_CALLS_PIN` (8+ characters, set in Vercel); the demo PIN does not open it.
- **Dropped by mistake → continue.** The tool also sends Sarvam's **User identifier** (a hash of the caller's number;
  Shesh hashes it again with `PHONE_SALT` and never sees the number). If the same caller dials again within 48 hours
  and their last call stopped mid-conversation, Shesh says "पिछली कॉल बीच में कट गई थी। वहीं से आगे बढ़ते हैं।" after
  the consent yes and repeats the question that was waiting. A call ended with "बंद करो", or one whose case is
  already ready, starts fresh.
- **Identity and filing.** The phone never takes UAN, Aadhaar or OTP (Sarvam records the call, and a voice proves
  nothing about who is speaking). When a case is ready Shesh asks "क्या यह केस हेल्प डेस्क को भेज दूँ?"; on a yes it opens
  a console case (Cases tab) whose record says *identity NOT verified*, and tells the caller its number. The officer
  verifies identity when the caller comes or calls with that number (`identity_verified` in the console), and the
  grievance is filed with the member's own UAN and OTP on EPFiGMS. The Phone calls tab refreshes every 3 seconds, so
  the desk watches the call, the draft and the case form while the caller is still speaking.
- **Nominee or dependant.** After the help-desk yes, Shesh asks whose PF it is ("मेरा अपना" or "नॉमिनी"); a nominee or
  dependant is asked only the relation (never names) and told to bring their own ID, the member's PF number, proof of
  nomination or relation, and the death certificate if the member has died. A death or family claim skips straight to
  the relation. The console case shows *Filed by*.
- **Silence.** Sarvam nudges in Hindi after 8 and 10 seconds (agent v4). If Sarvam sends an empty turn, Shesh answers
  "मुझे आपकी आवाज़ नहीं आई। मैंने पूछा था: …" with the waiting question; after three, it ends politely and the call can
  be continued by dialling again within 48 hours.
- **A different speaker.** Shesh hears text, not voices. If the speaker's gender in Hindi first-person verbs ("मैं
  गया" / "मैं गई") flips after two consistent turns, Shesh asks for the member to speak, once per call, and notes a
  relation if one is given. English and Telugu carry no such signal. See [STACK_AND_SECURITY.md](STACK_AND_SECURITY.md).
- **Not built: calling back or texting the caller.** Shesh never receives the number (Sarvam's tool offers only the
  hash), SMS to Indian numbers needs DLT template registration and WhatsApp needs a verified Meta business. The draft
  waits on the Phone calls tab for the desk; the caller continues by dialling again.
- Hosted on Vercel: the tool's address is `https://shesh-alpha.vercel.app/api/sarvam/turn` and never changes. Vercel needs
  `SARVAM_TOOL_TOKEN` (the same value as Sarvam's secret) and a shared store (Upstash Redis via Vercel → Storage; its
  `KV_REST_API_URL`/`KV_REST_API_TOKEN` are accepted), or a call's second turn can land on an instance that never saw
  the first. `node tools/sarvam-check.mjs` checks all of it with a three-turn test call. A Mac/tunnel host also works
  (`node tools/sarvam-check.mjs <its address>`), but its address changes on every restart.

### What you set up at Sarvam (Claude does not)

1. Deploy → Phone Numbers → Rent from Sarvam (KYC, Individual or Corporate; paid from the Sarvam wallet, 30 days,
   auto-renews; the number is released if the wallet is short at renewal).
2. A new agent. **Greeting** (the consent line, so the caller's first answer is the yes or no):
   > नमस्ते, मैं शेष हूँ, PF के अटके पैसे में मदद करती हूँ। यह कॉल Sarvam के ज़रिए है; बातचीत की रिकॉर्डिंग और लिखा हुआ रूप Sarvam भारत में रखता है। अपना UAN, आधार, OTP या बैंक खाता नंबर मत बताइए। क्या आगे बढ़ें? हाँ या नहीं।
3. **Instructions:**
   > You are only the voice of Shesh. After EVERY caller turn, call tool:shesh_turn before saying anything. Then say the
   > tool's `say` text exactly, word for word, in the language it gives. Never add, drop, translate, summarise or
   > explain anything, never answer from your own knowledge, never ask your own questions. If `end_call` is true, say
   > the text and end the call. If the tool fails, say only: "एक पल, फिर से बोलिए।"
4. **Tool** (Build → Tools → API tool): name `shesh_turn`; When: During conversation; Method POST; URL:
   `https://shesh-alpha.vercel.app/api/sarvam/turn`; Auth: Bearer token = the line in `~/shesh-vaani/sarvam-tool.token`
   (also set as `SARVAM_TOOL_TOKEN` in Vercel);
   Body: `interaction_id` = Agent variable **Interaction ID** (scroll the list; its search box does not find it);
   `caller` = Agent variable **User identifier** (for continuing a dropped call);
   `utterance` = Let the agent decide, described as "The caller's last words, copied exactly as heard, in the caller's
   own language and script. Do not translate, summarise, correct or add anything."; Token: Create new secret, paste
   the token; press Send once so the reply's fields appear, then Response: `Say exactly, word for word: @say`;
   Max wait 15 s; If it fails: "एक पल, फिर से बोलिए।". Sarvam calls from `4.213.167.70` and `35.154.84.150`.
   After changing the greeting, open **Translations** and put the exact consent line in the Hindi, English and Telugu
   rows (male and female): Sarvam's regenerate rewords the Hindi and leaves Hindi text in the English row; a stale
   translation makes calls open with Sarvam's default greeting. Settings: a female Hindi voice (Shesh speaks as a woman;
   tested with "Aparna - Support Agent"), Model temperature **Compliant**, starting language Hindi.
   Response template used: `Say exactly, word for word: @say` / `Then wait for the caller. If end_call is true, end the
   call after saying it. end_call: @end_call`. Sarvam also writes its own "Call summary" output variable (its model's
   summary, kept by Sarvam).
5. Outbound calls: Deploy → Campaigns (a CSV with the numbers to call). Test by calling your own number first.
6. Whenever the tool's URL changes (only if you move off Vercel): edit the tool, **commit a new agent version**, then
   Deploy → Inbound calls → "Shesh PF helpline" → Pause to edit → choose that version. Check every morning with
   `node tools/sarvam-check.mjs` (Vercel by default: token present, call state shared, a three-turn call holds).

**Live since 12 Dec 2026:** 080 6427 2179 (Sarvam Managed, Vobiz), inbound deployment "Shesh PF helpline", agent
"Shesh PF helper" v5 (tool on Vercel since 13 Dec; v3 adds the caller field, v4 the Hindi nudges, v5 limits the line to Hindi, English and Telugu), every day 00:00–23:59 IST. Sarvam's own "Call summary" output variable is kept on purpose (the
team reads calls with it); it is Sarvam's model's summary, stored by Sarvam.

### Tested without an account

`tests/sarvam-agent.test.mjs` plays the tool against the server: no token → off, wrong token refused, consent first,
a "no" keeps nothing and ends the call, whole calls in Hindi, English and Telugu, "बंद करो" ends the call, an OTP is
never repeated. Sarvam's Test agent → Chat ran a whole call on 12 Dec 2026: consent, a settled-but-not-received complaint read back
word for word, an OTP not repeated, "बंद करो" ended the call. No phone has rung through Sarvam yet (needs a rented number).
