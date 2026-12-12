#!/usr/bin/env bash
# Start Shesh with VAANI speech on this Mac: SraVaani fine-tune (recognition), DhVaani (voice), and the Shesh server.
#
#   tools/vaani-local.sh            start all three (Ctrl-C stops them)
#   tools/vaani-local.sh --tunnel   also give Shesh a public https address (Cloudflare quick tunnel), for a phone or a
#                                   judge's browser, and for Twilio's webhooks. The address changes on every start.
#   tools/vaani-local.sh --service  what the login agent runs (tools/shesh-service.sh install): --tunnel, plus it
#                                   clears its own leftovers, keeps the Mac awake while serving, writes the address
#                                   to ~/shesh-vaani/public-url.txt, shows a notification, and exits if any part stops
#                                   so launchd starts everything again.
#   VAANI_HOME=… NEMO=… PORTALS=… tools/vaani-local.sh
#
# Defaults: models and Python environments in ~/shesh-vaani (venv-nemo, venv-tts, dhvaani, ref/, cache/), the
# vaani_service code from ~/shesh-portals, your .nemo in ~/Downloads. Everything listens on 127.0.0.1 only.
set -euo pipefail
VAANI_HOME="${VAANI_HOME:-$HOME/shesh-vaani}"
PORTALS="${PORTALS:-$HOME/shesh-portals}"
# The model is read from ~/shesh-vaani/models if it is there (a background agent cannot read ~/Downloads on macOS).
NEMO_HOME="$VAANI_HOME/models/SraVaani_Shesh_finetuned.nemo"
[ -e "$NEMO_HOME" ] && NEMO="${NEMO:-$NEMO_HOME}"
NEMO="${NEMO:-$HOME/Downloads/SraVaani_Shesh_finetuned.nemo}"
SHESH_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PORT:-3000}"
# One random key per run, shared by Shesh and both VAANI processes; never written to disk.
KEY="${VAANI_KEY:-$(openssl rand -hex 24)}"
TUNNEL=0; SERVICE=0
[ "${1:-}" = "--tunnel" ] && TUNNEL=1
[ "${1:-}" = "--service" ] && TUNNEL=1 && SERVICE=1

for f in "$VAANI_HOME/venv-nemo/bin/python" "$VAANI_HOME/venv-tts/bin/python" "$VAANI_HOME/dhvaani/dhvaani.py" "$VAANI_HOME/ref/ref24.wav" "$VAANI_HOME/ref/ref.txt" "$PORTALS/vaani_service/app.py" "$NEMO"; do
  [ -e "$f" ] || { echo "missing: $f" >&2; exit 1; }
done
command -v ffmpeg >/dev/null || { echo "ffmpeg is required (brew install ffmpeg)" >&2; exit 1; }
mkdir -p "$VAANI_HOME/cache" "$VAANI_HOME/logs"
if [ "$SERVICE" = 1 ]; then
  # Leftovers of an earlier run that ended without cleaning up (only Shesh's own processes, matched by command line).
  pkill -f "uvicorn app:app --host 127.0.0.1 --port 876[56]" 2>/dev/null || true
  pkill -f "cloudflared tunnel --no-autoupdate --url http://127.0.0.1:$PORT" 2>/dev/null || true
  for pid in $(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null); do
    [ "$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" = "$SHESH_DIR" ] && kill "$pid" 2>/dev/null || true
  done
  sleep 2
  rm -f "$VAANI_HOME/public-url.txt"
fi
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
  # Public: no fake Twilio. Real calls use the Twilio settings in $VAANI_HOME/twilio.env (you fill it in; only you can
  # read it; never committed). The call state stays in this one process, so Upstash is not needed. Twilio's webhooks
  # and signatures use $URL.
  TW="$VAANI_HOME/twilio.env"
  if [ -f "$TW" ]; then
    [ "$(stat -f %Lp "$TW")" = 600 ] || { echo "$TW must be readable only by you: chmod 600 $TW" >&2; exit 1; }
    set -a; . "$TW"; set +a
  fi
  # Exotel (Indian numbers), the same way: $VAANI_HOME/exotel.env, filled in by you, chmod 600, never committed.
  EX="$VAANI_HOME/exotel.env"
  if [ -f "$EX" ]; then
    [ "$(stat -f %Lp "$EX")" = 600 ] || { echo "$EX must be readable only by you: chmod 600 $EX" >&2; exit 1; }
    set -a; . "$EX"; set +a
    # The Voicebot applet's URL holds the stream password and the tunnel address, so it changes on every start:
    # written to a private file for you to paste into the Exotel flow, never printed.
    if [ -n "${EXOTEL_STREAM_USER:-}" ] && [ -n "${EXOTEL_STREAM_PASS:-}" ]; then
      (umask 077; node -e 'const e=encodeURIComponent;console.log(`wss://${e(process.env.EXOTEL_STREAM_USER)}:${e(process.env.EXOTEL_STREAM_PASS)}@${process.argv[1].replace(/^https:\/\//,"")}/api/exotel/stream?sample-rate=8000`)' "$URL" > "$VAANI_HOME/exotel-applet-url.txt")
      echo "Exotel: new Voicebot applet URL in $VAANI_HOME/exotel-applet-url.txt (paste it into your Exotel flow)"
    fi
  fi
  # Cases and member history persist across restarts in $VAANI_HOME/state (encrypted with a key kept there, chmod 600).
  # Delete that folder to start from an empty demo.
  ST="$VAANI_HOME/state"; mkdir -p "$ST"; chmod 700 "$ST"
  for f in session.key phone.salt; do [ -s "$ST/$f" ] || (umask 077; openssl rand -hex 24 > "$ST/$f"); done
  EXTRA=(PUBLIC_ORIGIN="$URL" TRUST_CF_IP=1 SHESH_SINGLE_PROCESS=1 SESSION_KEY="${SESSION_KEY:-$(cat "$ST/session.key")}" PHONE_SALT="${PHONE_SALT:-$(cat "$ST/phone.salt")}" SHESH_DATA_FILE="$ST/shesh-data.json")
  unset CALL_MOCK
  # The tunnel address is new on every start, so the Twilio number's incoming-call webhook must follow it. Only when
  # twilio.env says TWILIO_SET_WEBHOOK=1. The credentials go to curl on stdin, not on its command line.
  if [ "${TWILIO_SET_WEBHOOK:-0}" = 1 ] && [ -n "${TWILIO_ACCOUNT_SID:-}" ] && [ -n "${TWILIO_AUTH_TOKEN:-}" ] && [ -n "${TWILIO_FROM:-}" ]; then
    API="https://api.twilio.com/2010-04-01/Accounts/$TWILIO_ACCOUNT_SID"
    auth() { printf 'user = "%s:%s"\n' "$TWILIO_ACCOUNT_SID" "$TWILIO_AUTH_TOKEN"; }
    PN="$(auth | curl -s -K - -G "$API/IncomingPhoneNumbers.json" --data-urlencode "PhoneNumber=$TWILIO_FROM" | grep -o '"sid": *"PN[0-9a-f]*"' | head -1 | grep -o 'PN[0-9a-f]*' || true)"
    if [ -n "$PN" ] && auth | curl -sf -K - -o /dev/null "$API/IncomingPhoneNumbers/$PN.json" --data-urlencode "VoiceUrl=$URL/api/call/incoming" -d VoiceMethod=POST; then
      echo "Twilio: incoming calls to $TWILIO_FROM now go to $URL/api/call/incoming"
    else echo "Twilio: could not set the incoming-call webhook for $TWILIO_FROM (check twilio.env)" >&2; fi
  fi
fi
env SPEECH_PROVIDER=vaani VAANI_ASR_URL=http://127.0.0.1:8766 VAANI_TTS_URL=http://127.0.0.1:8765 VAANI_KEY="$KEY" PORT="$PORT" HOST=127.0.0.1 "${EXTRA[@]}" \
  node server.mjs > "$VAANI_HOME/logs/shesh.log" 2>&1 & pids+=($!)
for i in $(seq 1 30); do curl -fs "127.0.0.1:$PORT/healthz" >/dev/null && break; sleep 1; done
[ "$SERVICE" = 1 ] && { caffeinate -ims -w $$ & pids+=($!); }   # no idle sleep while serving (a closed lid on battery still sleeps)
# Load both models now (the .nemo takes ~40 s, DhVaani ~5 s), so the first caller does not wait for it.
tmpw="$VAANI_HOME/logs/probe.wav"; ffmpeg -hide_banner -loglevel error -y -f lavfi -i "sine=frequency=300:duration=1" -ar 8000 -ac 1 "$tmpw"
curl -s -m 180 -o /dev/null -X POST "127.0.0.1:8766/transcribe?lang=hi-IN" -H "X-Vaani-Key: $KEY" --data-binary @"$tmpw" || true
curl -s -m 180 -o /dev/null -X POST 127.0.0.1:8765/speak -H "X-Vaani-Key: $KEY" -H 'Content-Type: application/json' -d '{"text":"नमस्ते।","lang":"hi-IN"}' || true
echo "Shesh with VAANI: http://localhost:$PORT  (phone-call page /call.html, officer console /authority.html)"
if [ "$TUNNEL" = 1 ]; then
  echo "Public address (this run only): $URL"
  echo "  For real calls, point your Twilio number's incoming webhook at $URL/api/call/incoming yourself."
fi
echo "Logs: $VAANI_HOME/logs. First warm-up (renders the demo's lines, ~20–30 min once): SHESH=http://localhost:$PORT node tools/vaani-warm.mjs"
if [ "$TUNNEL" = 1 ]; then
  (umask 077; printf '%s\n' "$URL" > "$VAANI_HOME/public-url.txt")
  [ "$SERVICE" = 1 ] && osascript -e "display notification \"$URL\" with title \"Shesh is live\" subtitle \"New public address (also in ~/shesh-vaani/public-url.txt)\"" 2>/dev/null || true
fi
# Stay up while every part is up. If one stops, exit (the trap stops the rest): under launchd, everything restarts.
# Every 2 minutes the speech model hears the 1-second probe: after a quiet spell its first real answer took ~10 s.
tick=0
while :; do
  for p in "${pids[@]}"; do kill -0 "$p" 2>/dev/null || { echo "$(date '+%F %T') a part of Shesh stopped (pid $p); stopping the rest" >&2; exit 1; }; done
  sleep 5; tick=$((tick+1))
  if [ $((tick % 24)) = 0 ] && [ -s "$tmpw" ]; then curl -s -m 30 -o /dev/null -X POST "127.0.0.1:8766/transcribe?lang=hi-IN" -H "X-Vaani-Key: $KEY" --data-binary @"$tmpw" || true; fi
done
