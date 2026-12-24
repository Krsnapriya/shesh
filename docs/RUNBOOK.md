# Runbook: when something breaks

**Targets:**
- **Recovery point: 24 hours, once nightly backups run.** They are not scheduled yet: the repo is public, so backups must not be GitHub artifacts. The owner runs `tools/backup.mjs` nightly on a private machine (for example the Mac's launchd), or sends the file to a private bucket.
- **Recovery time: 30 minutes** to restore the store.
- **Rolling back a bad deploy: 5 minutes.**

These are targets, not measured guarantees. The restore was drilled only against a stand-in store in `tests/backup.test.mjs`. The first live drill is still to do (see the end of this runbook).

## The site is down or wrong
1. **Check health.** Open https://shesh-alpha.vercel.app/api/health. A 503 means the store is unreachable; the `commit` field shows which code is live.
2. **Check the monitor issue on GitHub** (label `monitor`) and the latest "Monitor" workflow run.
3. **If it's a bad deploy, roll back.** In Vercel, go to Deployments, open the last good one, and choose **Promote to Production**. The deploy gate stops most bad commits, but not provider or configuration changes.
4. **If the store is down** (Upstash status page): the app keeps the conversation in the browser, so `/api/turn` keeps working. Case saving and team pages fail with an error rather than hanging, because every store call has a 5-second limit.
5. **If a provider is slow or down** (Sarvam, Twilio, WhatsApp, Gemini): every outside call has a time limit (5 to 25 seconds) and the app falls back. Conversations go on by rules; translations fall back to the checked Hindi.

## Restore the store
1. Take the newest backup file from its private location (never GitHub: the repo is public).
2. Check that it opens: `BACKUP_KEY=… node tools/backup.mjs verify shesh-store.enc`.
3. Create an empty Upstash database, or empty the damaged one.
4. Run `UPSTASH_REDIS_REST_URL=… UPSTASH_REDIS_REST_TOKEN=… BACKUP_KEY=… node tools/backup.mjs restore shesh-store.enc`.
5. If it's a new database, point Vercel's `UPSTASH_*` settings at it and redeploy. **Keep `SESSION_KEY` and `PHONE_SALT` unchanged**, or the restored values can't be opened.
6. Check `/api/health`, open the officer console, and sign in with a passkey.

## Key loss
- **Losing `SESSION_KEY`** makes every stored value unreadable. Keep it in a password manager.
- **Losing `BACKUP_KEY`** makes every backup unreadable. Keep it in a password manager too, separately from GitHub.

## First live drill (owner, once)
Restore last night's backup into a scratch Upstash database, then run `verify`. Note how long the restore took, and record the date here.

## Rotate SESSION_KEY (if it may have leaked)
1. Take a backup first (`tools/backup.mjs backup`).
2. Do a dry run: `OLD_SESSION_KEY=… NEW_SESSION_KEY=… UPSTASH_…=… node tools/rotate-key.mjs`. It counts what it would change and must report `failed: 0`.
3. Run it again with `--apply`, then straight away set `SESSION_KEY` to the new value on Vercel and redeploy. Requests in between can't open the re-sealed values, so do this in a quiet hour.
4. Check `/api/health` and open one case.

## Release records
Every push to `main` produces a CI artifact named `release-record-<commit>`, kept 90 days. It lists every web dependency with its version and hash, the SHA-256 of every served file, and the deploy gate's results. To check what is live, compare the `/api/health` commit with that record.
