# Shesh: Round 2 submission summary

> **Finale update (12 Dec 2026, evening):** Sarvam is back for one job only: Indian phone calls. **+91 80642 72179** is answered by a Sarvam voice agent that calls Shesh's rules on every turn (docs/CALLS.md). The web app's speech stays self-hosted VAANI.
>
> **Earlier the same day:** Sarvam was removed (its account had no credits and every call failed). Speech now runs on self-hosted VAANI on our Mac; understanding is the rules reader alone; photos are read by Tesseract on the server. See [docs/VAANI.md](docs/VAANI.md). The text below is kept as submitted.

**Theme:** Civic Services · **Built on:** our Round 1 idea

**Live:** https://shesh-alpha.vercel.app · **Code:** https://github.com/Krsnapriya/shesh · **Deck:** `deck/Shesh_Finale_Deck.pdf` (finale, 10 slides; earlier: `deck/Shesh_Pitch_Deck.pdf`) · **Call:** +91 80642 72179

**Run:** `docker compose up` → http://localhost:3000 (no keys needed; shows “Sarvam key not set” and uses browser speech). Add `SARVAM_API_KEY` (see `.env.example`) for the full Sarvam experience.

**What it is:** a voice-first companion for EPFO members whose PF withdrawal shows “Settled” while their bank shows nothing. The worker speaks in their own language; Shesh understands (Saaras v4 + two independent readers: rules and Sarvam-105B, gated by MeaningLock), reads the claim screenshot and the passbook (Sarvam Vision + **PassbookMatch**), finds root causes (merged-bank IFSC, cross-script name mismatch), drafts the follow-up, and opens a case with the escalation ladder (EPFiGMS → 14470 → RTI → CPGRAMS; bank → RBI), reminders, an HR message, a diary of what officials said, a basic-phone SMS, a helper link and a help-desk view.

**Verified:** 75 automated tests · Docker image built and smoke-tested in CI with no keys · 26 live Sarvam checks on the public URL after every deploy.

**Honest limits:** fictional data only; not affiliated with EPFO; no bank access, OTPs or automatic filing; accuracy on real field recordings and outcomes with real workers are not yet measured.
