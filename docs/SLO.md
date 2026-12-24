# Service targets (SLOs)

Each target is measured on its own. There is no single combined reliability score. These are targets for the beta, not promises.

| What | Target | How it is measured | Where it shows |
|---|---|---|---|
| Site up | 99% of 30-minute canary runs pass `/api/health` | `tools/canary.mjs` in `.github/workflows/monitor.yml` | `monitor` issue, label `canary-down` |
| Key conversations understood | 100% of the 5 canary conversations | the same canary | `monitor` issue |
| Speed | 95% of canary requests in ≤ 2,000 ms (p95) | the canary times every request | `monitor` issue, label `slow` (comments only when this changes) |
| Wrong facts or actions in the benchmark | 0 | deploy gate (`tools/deploy-gate.mjs`) | the deploy is skipped |
| Regressions from real stumbles | 0 failing `regression` tests | deploy gate, strict | the deploy is skipped |
| Data loss on restore | ≤ 24 h (recovery point) | `tools/backup.mjs`, run nightly on a private machine (not scheduled yet) | `docs/RUNBOOK.md` |
| Restore time | ≤ 30 min (recovery time) | first live drill still to do | `docs/RUNBOOK.md` |

**Baseline**, from the first live canary with timings (24 Dec, Mumbai region, run from India): 19 requests, p50 280 ms, p95 1,101 ms.

**Tracing:** every API response carries an `X-Request-Id`. The server logs one JSON line per API request with route, status and duration (no words, no IP). That lets a tester's report be matched to the log in Vercel → Logs.

**Not measured yet:** speed seen by real users in the browser, speech-provider failure rates (no provider is live on the public site), and cost.
