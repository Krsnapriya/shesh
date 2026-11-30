# Shesh — 3-minute demo (shot list)

Record in Chrome on https://shesh-alpha.vercel.app with https://shesh-alpha.vercel.app/recorder.html (open it from the same site, headphones with mic on). Real voice only. Target 2:45.

| Time | Do / say | Must be visible |
|---|---|---|
| 0:00–0:12 | **Narrate:** “A PF withdrawal says *Settled*. The worker can’t find the money. The grievance reply says *settled* again. Shesh is for what happens after a case is closed.” | Neon home, orb idle |
| 0:12–0:30 | Click **Try the sample screenshot**. Sarvam Vision scans it; Shesh reads back amount and dates. Say **“haan, sahi hai.”** | Scan animation → extracted fields, *Document says* facts |
| 0:30–0:45 | (Hands-free is on, so just talk.) **“Complaint close ho gayi, par mere paise nahi aaye.”** Shesh: *Settled doesn’t prove the money arrived. Did I understand right?* **“Haan.”** | Orb turns cyan when listening, pink when speaking |
| 0:45–1:10 | **The moment.** While Shesh is speaking, **talk over it:** **“Ruko… kal ek payment aaya tha. PF ka tha ya salary ka, pata nahi.”** It stops instantly and asks: *Did the bank SMS say PF or EPFO?* | **Meaning Lens**: three branches pulse (PF / salary / unknown), blocked conclusions in red; **Two readers** both ✓ |
| 1:10–1:25 | **Narrate:** “Two independent readers, rules and Sarvam-105B, must agree before Shesh commits. When a meaning could change the outcome, it asks one question. It never guesses.” | Readers panel |
| 1:25–1:50 | **“Haan, EPFO likha tha.”** → *How much came?* → **“bas das hazaar.”** | Lens: *Partial PF amount* locks green, *Full* struck out; facts update |
| 1:50–2:15 | **“Haan, bana do.”** Shesh reads the draft. **“Isko English mein kar do.”** | Draft panel glows; WhatsApp share button |
| 2:15–2:40 | **Language switch:** Start over → No screenshot, just talk → speak Telugu (or any language you speak): **“నా పీఎఫ్ డబ్బులు ఇంకా బ్యాంకులో రాలేదు.”** Shesh replies **in Telugu** with a Telugu voice. | Caption in Telugu with Hindi underneath |
| 2:40–2:55 | **Narrate:** “Most voice apps capture what people say. Shesh preserves what they mean, in their language. The worker stays in control: nothing is sent, nothing is guessed.” | Facts + draft |

**Rules:** if speech recognition mishears, correct it out loud. That *is* the product. Don't use the typed shortcuts in the main take. Upload as **Unlisted**.

YouTube accepts the `.webm` from the recorder. Optional: `tools/finish-video.sh ~/Downloads/shesh-demo.webm` → loudness-normalised MP4.
