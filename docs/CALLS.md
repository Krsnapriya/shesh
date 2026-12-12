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

Both use the same engine (`public/conversation.js`), the same two fictional callers (`public/personas.js`) and the same voice provider.

## The two fictional callers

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

## Exotel: calls to Indian numbers

Twilio cannot reliably call Indian mobiles from an Indian number, so Shesh can also place and take calls through
**Exotel**. The same call engine runs (`channels/call.mjs`): the same press-1 consent, questions, voice filing, officer
callback, PIN, allowed-numbers list and daily caps. Only the transport changes (`channels/exotel.mjs`):

- Exotel's **Voicebot applet** streams the caller's audio to Shesh over a WebSocket (`/api/exotel/stream`) and plays
  what Shesh streams back. Shesh decides when the caller has finished speaking (about 0.9 s of quiet, 25 s at most;
  `#` also ends an answer) and reads the keypad from the stream.
- Each answer is held in memory for its one transcription and then dropped. Shesh never stores the phone number.
- The consent line names Exotel instead of Twilio on these calls.
- **Mac/tunnel only.** A WebSocket needs a long-running server; the Vercel backup cannot take Exotel calls.

### What you set up (Claude does not)

1. An Exotel account with business KYC, and an **ExoPhone** (Exotel's Indian number). Ask Exotel to enable
   Voicebot/streaming on the account if the applet is not in your App Bazaar.
2. A call flow in App Bazaar: **Voicebot** applet, then Hangup. Note the flow's App ID.
   **Turn Exotel's own call recording off** in the flow: the consent line tells callers recordings are deleted.
3. `~/shesh-vaani/exotel.env` (`chmod 600`; never committed):

   ```sh
   CALL_PROVIDER=exotel            # the help desk's call buttons use Exotel
   EXOTEL_ACCOUNT_SID=...
   EXOTEL_API_KEY=...
   EXOTEL_API_TOKEN=...
   EXOTEL_API_HOST=api.exotel.com  # the API host your Exotel dashboard shows (it differs by region)
   EXOTEL_CALLER_ID=...            # your ExoPhone
   EXOTEL_APP_ID=...               # the flow with the Voicebot applet
   EXOTEL_STREAM_USER=shesh
   EXOTEL_STREAM_PASS=...          # 16+ random characters: only Exotel's applet may open the stream
   CALL_PIN=...                    # 8+ characters, for the help desk
   CALL_ALLOWED_NUMBERS=+91...,+91...
   ```

4. Restart the service (`tools/shesh-service.sh restart`). It writes the applet URL, with the stream password and
   the new tunnel address in it, to `~/shesh-vaani/exotel-applet-url.txt`. Paste it into the Voicebot applet's URL
   field. **The quick tunnel's address changes on every restart, so this step repeats after every restart**, unless
   you move to a named Cloudflare tunnel with a fixed address.

Incoming calls to the ExoPhone go through the same flow; Shesh answers them as the fictional inbound caller
(`INBOUND_PERSONA`), limited per caller and per day.

### Tested without an account

`tests/exotel.test.mjs` plays Exotel against the server: the start, media, dtmf, mark and stop messages, a full
call to a filed complaint, a callback confirmed on the keypad, consent refused, a wrong stream password refused.
No phone has rung through Exotel yet: that needs your account.
