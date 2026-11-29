# Shesh — 3-minute YouTube demo (shot list)

Record in Chrome with the hosted recorder https://krsnapriya.github.io/shesh/recorder.html against the live site https://krsnapriya.github.io/shesh/ (headphones with mic on). Nothing runs locally. Real voice only. Speak Hindi/Hinglish to Shesh; narrate to judges in short English lines. Target 2:40–2:55.

| Time | You do / say | What must be visible |
|---|---|---|
| 0:00–0:15 | **Narrate:** “A PF withdrawal says *Settled*. The worker checks their bank and can’t find the money. The grievance reply just says *settled* again. Shesh is for what happens after a case is closed.” | Shesh home screen, disclaimer banner |
| 0:15–0:30 | Click **Use fictional response**. Shesh reads the claim aloud. Say **“haan.”** | Fact cards: *Document says* |
| 0:30–0:50 | Tap mic: **“Complaint close ho gayi, par mere paise nahi aaye.”** Shesh: *Settled doesn’t prove the money arrived. Did I understand right?* Say **“haan.”** | Live transcript, *You said* card |
| 0:50–1:15 | **The moment.** While Shesh is speaking, tap mic and **interrupt**: **“Ruko… kal ek payment aaya tha. PF ka tha ya salary ka, pata nahi.”** Shesh stops instantly and asks: *क्या बैंक मैसेज में PF या EPFO लिखा है?* | Playback stops mid-sentence |
| 1:15–1:35 | **Narrate:** “Most assistants would guess here. If it guesses PF, the worker loses their case. If it guesses not paid, it drafts a false complaint. Shesh asks the one question that changes the next step.” Open **Why Shesh asked** / decision trace. | 3 competing readings, blocked conclusions |
| 1:35–2:05 | Say **“Pata nahi.”** → Shesh: source unknown, shall I prepare a reference request? Say **“haan.”** Shesh reads the draft. Say **“English mein”**, then **“short karo.”** | Draft asks for date, amount, UTR, and does not claim non-payment |
| 2:05–2:30 | **Clear session**, fast-forward to the payment question, then say **“Haan PF ka tha”** → **“das hazaar.”** **Narrate:** “Same story, different answer: now there’s a ₹38,500 gap, and the draft changes to a reconciliation request.” | Different draft text |
| 2:30–2:45 | Say **“mera OTP 4 8 2 9 1 3 hai.”** Shesh refuses it. | `[REDACTED]` in transcript |
| 2:45–2:58 | **Narrate:** “Most voice apps capture what people say. Shesh preserves what they mean. The worker stays in control: nothing is sent, nothing is guessed.” | Fact cards + draft, GitHub/live link on screen |

**Rules:** if speech recognition mishears, keep going and correct it by voice ("nahi, maine kaha…"): that *is* the product. Do not cut to typed input in the main take. Upload as **Unlisted**, title: `Shesh — voice-first help when EPFO says "Settled" (India Runs on Voice, Round 2)`.

Upload: YouTube accepts the `.webm` from the recorder directly. Optional: `tools/finish-video.sh ~/Downloads/shesh-demo.webm` makes a loudness-normalised MP4 if you have ffmpeg.
