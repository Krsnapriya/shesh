# Shesh — 3-minute demo (shot list)

Record in Chrome on https://shesh-alpha.vercel.app with https://shesh-alpha.vercel.app/recorder.html (open it from the same site, headphones with mic on). Real voice only. Target 2:45.

| Time | Do / say | Must be visible |
|---|---|---|
| 0:00–0:12 | **Narrate:** “A PF withdrawal says *Settled*. The worker can’t find the money. The grievance reply says *settled* again. Shesh is for what happens after a case is closed.” | Neon home, orb idle |
| 0:12–0:30 | Click **Try the sample screenshot**. Sarvam Vision scans it; Shesh reads back amount and dates. Say **“haan, sahi hai.”** | Scan animation → extracted fields, *Document says* facts |
| 0:30–0:45 | (Hands-free is on, so just talk.) **“Complaint close ho gayi, par mere paise nahi aaye.”** Shesh: *Settled doesn’t prove the money arrived. Did I understand right?* **“Haan.”** | Orb turns cyan when listening, pink when speaking |
| 0:45–1:10 | **The moment.** While Shesh is speaking, **talk over it:** **“Ruko… kal ek payment aaya tha. PF ka tha ya salary ka, pata nahi.”** It stops instantly and asks: *Did the bank SMS say PF or EPFO?* | **Meaning Lens**: three branches pulse (PF / salary / unknown), blocked conclusions in red; **Two readers** both ✓ |
| 1:10–1:25 | **Narrate:** “Two independent readers, rules and Sarvam-105B, must agree before Shesh commits. When a meaning could change the outcome, it asks one question. It never guesses.” | Readers panel |
| 1:25–1:50 | **The breakthrough.** Instead of answering, click **📷 Sample passbook** (or show a real fictional passbook). **Narrate:** “Most workers can't tell PF from salary. So Shesh reads the passbook.” Shesh: *the ₹18,200 on the 12th comes every month and says SAL, so it's salary; and nothing matching ₹48,500 arrived after the settlement. Is that right?* Say **“haan.”** | PassbookMatch panel: red **No PF credit · 85%**, salary tag, reasons; readers panel: *passbook evidence, confirmed by you* |
| 1:50–2:10 | **“Haan, bana do.”** Shesh: *message ready on screen* and immediately asks **which bank?** → **“Syndicate Bank”** → warns it merged into Canara Bank (old IFSC can bounce). Names: **“Ramesh Kumar Yadav”** / **“R. K. Yadav”** → flagged. | Diagnosis cards; **case opens** with “fix bank KYC” as step 1 |
| 2:10–2:30 | **Narrate:** “And it doesn't stop at a draft.” Scroll the ladder: where it goes, who reads it, when to move up. Say **“14470 ne bola payment wapas aa gaya”** → logged in the diary. Tap **Message HR** and **Share with a helper**. | Ladder ticks; helper link |
| 2:30–2:40 | (Optional, if time) Telugu: “నా పీఎఫ్ డబ్బులు ఇంకా రాలేదు” → reply in Telugu. | Telugu caption |
| 2:40–2:55 | **Narrate:** “Most voice apps capture what people say. Shesh preserves what they mean, in their language. The worker stays in control: nothing is sent, nothing is guessed.” | Facts + draft |

**Rules:** if speech recognition mishears, correct it out loud. That *is* the product. Don't use the typed shortcuts in the main take. Upload as **Unlisted**.

YouTube accepts the `.webm` from the recorder. Optional: `tools/finish-video.sh ~/Downloads/shesh-demo.webm` → loudness-normalised MP4.

---

# Finale: live stage demo (about 3 minutes, your own voice)

The recorded shot list above is the Round 1 video (made with the earlier Sarvam stack, removed on 12 Dec 2026). The finale runs on the stack below.

**What runs:** the Mac service (`tools/vaani-local.sh` under launchd): VAANI speech on the Mac (SraVaani listening, DhVaani speaking), Tesseract reading photos, the rules reader deciding, a Cloudflare tunnel giving the public link. No cloud speech or language model is called.

**Setup, the morning of:**
- Open the address in `~/shesh-vaani/public-url.txt` (it changes when the service restarts). `/api/capabilities` must say `"provider":"vaani"`.
- Warm the voices once: `SHESH=<that address> node tools/vaani-warm.mjs` (Hindi demo lines, then `--languages` for English and Telugu). Cached lines play in under 0.2 s; a new sentence takes 3–6 s.
- Phone line: `node tools/sarvam-check.mjs` must say OK (the Sarvam tool reaches this Mac with the right token). If the service restarted, follow docs/CALLS.md step 6 first.
- Mac on power, lid open. Headphones (laptop speakers trigger barge-in). Your own hotspot.
- **Backup:** https://shesh-alpha.vercel.app. Browser voice, no photo reading (the sample buttons show the sample's values and say so), nothing saved on the server. Same rules, same replies.

| Beat | Say / do | The jury sees |
|---|---|---|
| 0:00 | "EPFO settled 8.31 crore claims last year and got 16 lakh grievances. We read 1,052 public complaints: when *Settled* money doesn't arrive, nearly 3 in 4 can't say why." (docs/EVIDENCE.md §1–2) | Title / evidence slide |
| 0:20 | **Try the sample screenshot** → "haan, sahi hai" → "complaint band ho gayi, par paise nahi aaye" → talk over Shesh: "ruko… kal ek payment aaya, PF tha ya salary, pata nahi" | Meaning Lens: three branches, two blocked; it asks one question |
| 1:00 | **Sample passbook**: "So Shesh reads the passbook." | ₹18,200 = salary (monthly pattern), no PF after settlement |
| 1:25 | **Two-ledger sample**: "Now the EPFO passbook too." | PF ₹31,200 ✓ arrived · Pension ₹17,300 ✕ not in account; spoken verdict |
| 1:55 | "We tried to break it": look-alike credits made it say "found" 82% of the time; now it says "confirm with your bank" (EVIDENCE §3) | Honest failure + fix |
| 2:00 | **Judge challenge** at `/breaker.html`: "You are the AI. Lie as confidently as you like." Set the model to 0.99 "payment came" against "paise nahi aaye" → Shesh asks instead. Run: 2,269 attacks, 0 wrong commitments outside 1 known limit, shown openly | A model may only propose; code decides. (On VAANI the rules reader runs alone; the breaker is how we show a model could be added without handing it the decision.) |
| 2:10 | **"Try to make it lie"**: "poora paisa aa gaya" after the passbook showed nothing | Shesh questions it against the passbook |
| 2:25 | **Hand a juror the mic**: "Talk about your PF in Hindi, English or Telugu." | Reply in their language, with the Hindi it was checked against underneath. Telugu lines are not yet reviewed by a native speaker: say so if asked. Other languages (Kannada, Tamil…) are not understood yet: Shesh asks again in Hindi. |
| 2:35 | **Hand a juror a phone: "Dial +91 80642 72179."** They say हाँ, then their PF problem; Shesh reads it back on the call. | A real call, no app; same rules as the screen |
| 2:45 | Case ladder: who reads it, when to move up; helper sheet | Close |

**If something fails on stage:** a slow first reply → keep talking, it is loading the voice; no voice at all → the reply is on screen and the browser speaks it; the link is down → Vercel backup, same flow.
