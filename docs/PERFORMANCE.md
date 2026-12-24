# Performance (24 Dec 2026)

**Measured, one local instance** (Mac, Node 26, memory store, rules only). Each conversation was 4 turns (`/api/turn`), run as N simultaneous conversations, with the load script in the session notes.

| Simultaneous conversations | Requests | Errors | Throughput | p50 | p95 | p99 |
|---|---|---|---|---|---|---|
| 50 | 200 | 0 | ~1,500 req/s | 21 ms | 53 ms | 57 ms |
| 200 | 800 | 0 | ~3,500 req/s | 44 ms | 71 ms | 80 ms |
| 500 | 1,405 of 2,000 | 177 connection resets | ~3,650 req/s | 54 ms | 174 ms | 212 ms |

The resets at 500 are likely the Mac's connection queue (macOS listen backlog); this was not isolated. A single 500-request burst of first turns returned 500 × 200.

**Measured live** (canary, Mumbai region, run from India, 19 requests): p50 280 ms, p95 1,101 ms. The difference from the local run is network and Vercel function start-up, plus one Upstash call per turn for the rate limit.

**Defect found and fixed:** on the public site (no model), every turn still counted against a per-instance daily budget meant for paid models: 2,500 turns per instance and 800 per IP per day. A help desk or campus sharing one IP would have been cut off after about 130 conversations. Now only turns that call a model count. The shared per-minute rate limit still applies.

## Capacity model (estimates, not measurements)
Assumptions:
- 6 turns per conversation, about 3 minutes per conversation.
- Vercel scales out instances on demand.
- Each turn makes 2 or 3 Upstash commands (rate limit, turn log).

| Daily users | Peak simultaneous (10% in the busiest hour) | Turns/s at peak | Upstash commands/day | Bottleneck to watch |
|---|---|---|---|---|
| 100 | ~2 | <1 | ~1.8k | none |
| 1,000 | ~17 | ~0.6 | ~18k | Upstash free-tier daily limit (check the plan) |
| 10,000 | ~170 | ~6 | ~180k | Upstash plan; Vercel function invocations |
| 100,000 | ~1,700 | ~60 | ~1.8M | Upstash cost; per-IP limits for shared networks; any paid speech/model provider's rate limit |

The rules engine is not the limit: one instance handled about 3,500 requests a second locally. The limits are the paid services around it. Nothing here was load-tested on Vercel. Doing that needs the owner's agreement, because it spends the real Upstash and Vercel quota.
