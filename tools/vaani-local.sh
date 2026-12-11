#!/usr/bin/env bash
# Start Shesh with VAANI speech on this Mac: SraVaani fine-tune (recognition), DhVaani (voice), and the Shesh server.
#
#   tools/vaani-local.sh            start all three (Ctrl-C stops them)
#   tools/vaani-local.sh --tunnel   also give Shesh a public https address (Cloudflare quick tunnel), for a phone or a
#                                   judge's browser, and for Twilio's webhooks. The address changes on every start.
#   VAANI_HOME=… NEMO=… PORTALS=… tools/vaani-local.sh
#
# Defaults: models and Python environments in ~/shesh-vaani (venv-nemo, venv-tts, dhvaani, ref/, cache/), the
# vaani_service code from ~/shesh-portals, your .nemo in ~/Downloads. Everything listens on 127.0.0.1 only.
set -euo pipefail
VAANI_HOME="${VAANI_HOME:-$HOME/shesh-vaani}"
PORTALS="${PORTALS:-$HOME/shesh-portals}"
NEMO="${NEMO:-$HOME/Downloads/SraVaani_Shesh_finetuned.nemo}"
SHESH_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PORT:-3000}"
# One random key per run, shared by Shesh and both VAANI processes; never written to disk.
KEY="${VAANI_KEY:-$(openssl rand -hex 24)}"
TUNNEL=0; [ "${1:-}" = "--tunnel" ] && TUNNEL=1

for f in "$VAANI_HOME/venv-nemo/bin/python" "$VAANI_HOME/venv-tts/bin/python" "$VAANI_HOME/dhvaani/dhvaani.py" "$VAANI_HOME/ref/ref24.wav" "$VAANI_HOME/ref/ref.txt" "$PORTALS/vaani_service/app.py" "$NEMO"; do
  [ -e "$f" ] || { echo "missing: $f" >&2; exit 1; }
done
command -v ffmpeg >/dev/null || { echo "ffmpeg is required (brew install ffmpeg)" >&2; exit 1; }
mkdir -p "$VAANI_HOME/cache" "$VAANI_HOME/logs"
pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

cd "$PORTALS/vaani_service"
VAANI_SHARED_KEY="$KEY" VAANI_ENABLE_ASR=1 VAANI_ASR_BACKEND=nemo VAANI_NEMO_PATH="$NEMO" HF_HUB_DISABLE_TELEMETRY=1 \
  "$VAANI_HOME/venv-nemo/bin/python" -m uvicorn app:app --host 127.0.0.1 --port 8766 > "$VAANI_HOME/logs/asr.log" 2>&1 & pids+=($!)
VAANI_SHARED_KEY="$KEY" VAANI_ENABLE_TTS=1 VAANI_TTS_BACKEND=local VAANI_DHVAANI_DIR="$VAANI_HOME/dhvaani" \
  VAANI_VOICE_REF_WAV="$VAANI_HOME/ref/ref24.wav" VAANI_VOICE_REF_TEXT="$(cat "$VAANI_HOME/ref/ref.txt")" VAANI_CACHE_DIR="$VAANI_HOME/cache" VAANI_TTS_STEPS="${VAANI_TTS_STEPS:-8}" \
  HF_HUB_DISABLE_TELEMETRY=1 "$VAANI_HOME/venv-tts/bin/python" -m uvicorn app:app --host 127.0.0.1 --port 8765 > "$VAANI_HOME/logs/tts.log" 2>&1 & pids+=($!)
for p in 8765 8766; do for i in $(seq 1 90); do curl -fs "127.0.0.1:$p/healthz" >/dev/null && break; sleep 1; done; done

cd "$SHESH_DIR"
EXTRA=(CALL_MOCK="${CALL_MOCK:-1}")
if [ "$TUNNEL" = 1 ]; then
  command -v cloudflared >/dev/null || { echo "cloudflared is required for --tunnel (brew install cloudflared)" >&2; exit 1; }
  cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" > "$VAANI_HOME/logs/tunnel.log" 2>&1 & pids+=($!)
  URL=""; for i in $(seq 1 60); do URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$VAANI_HOME/logs/tunnel.log" | head -1 || true)"; [ -n "$URL" ] && break; sleep 1; done
  [ -n "$URL" ] || { echo "the tunnel did not start; see $VAANI_HOME/logs/tunnel.log" >&2; exit 1; }
  # Public: no fake Twilio. Real calls work if you exported TWILIO_*, CALL_PIN, CALL_ALLOWED_NUMBERS yourself; the
  # call state stays in this one process, so Upstash is not needed. Twilio's webhooks and signatures use $URL.
  EXTRA=(PUBLIC_ORIGIN="$URL" TRUST_CF_IP=1 SHESH_SINGLE_PROCESS=1 SESSION_KEY="${SESSION_KEY:-$(openssl rand -hex 24)}" PHONE_SALT="${PHONE_SALT:-$(openssl rand -hex 24)}")
  unset CALL_MOCK
fi
env SPEECH_PROVIDER=vaani VAANI_ASR_URL=http://127.0.0.1:8766 VAANI_TTS_URL=http://127.0.0.1:8765 VAANI_KEY="$KEY" PORT="$PORT" HOST=127.0.0.1 "${EXTRA[@]}" \
  node server.mjs > "$VAANI_HOME/logs/shesh.log" 2>&1 & pids+=($!)
for i in $(seq 1 30); do curl -fs "127.0.0.1:$PORT/healthz" >/dev/null && break; sleep 1; done
# Load both models now (the .nemo takes ~40 s, DhVaani ~5 s), so the first caller does not wait for it.
tmpw="$(mktemp -t shesh-probe).wav"; ffmpeg -hide_banner -loglevel error -y -f lavfi -i "sine=frequency=300:duration=1" -ar 8000 -ac 1 "$tmpw"
curl -s -m 180 -o /dev/null -X POST "127.0.0.1:8766/transcribe?lang=hi-IN" -H "X-Vaani-Key: $KEY" --data-binary @"$tmpw" || true; rm -f "$tmpw"
curl -s -m 180 -o /dev/null -X POST 127.0.0.1:8765/speak -H "X-Vaani-Key: $KEY" -H 'Content-Type: application/json' -d '{"text":"नमस्ते।","lang":"hi-IN"}' || true
echo "Shesh with VAANI: http://localhost:$PORT  (phone-call page /call.html, officer console /authority.html)"
if [ "$TUNNEL" = 1 ]; then
  echo "Public address (this run only): $URL"
  echo "  For real calls, point your Twilio number's incoming webhook at $URL/api/call/incoming yourself."
fi
echo "Logs: $VAANI_HOME/logs. First warm-up (renders the demo's lines, ~20–30 min once): SHESH=http://localhost:$PORT node tools/vaani-warm.mjs"
wait
