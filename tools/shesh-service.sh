#!/bin/bash
# Run Shesh (VAANI voice, document reading, Cloudflare quick tunnel) as a login agent on this Mac: it starts when you
# log in and starts again if any part stops. The public address changes on every start: see `url`.
#
#   tools/shesh-service.sh install     write ~/Library/LaunchAgents/com.shesh.vaani.plist and start it
#   tools/shesh-service.sh uninstall   stop it and remove that file
#   tools/shesh-service.sh restart     stop and start (a new public address)
#   tools/shesh-service.sh status      is it running, and the current address
#   tools/shesh-service.sh url         the current public address
set -euo pipefail
LABEL=com.shesh.vaani
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SHESH_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VAANI_HOME="${VAANI_HOME:-$HOME/shesh-vaani}"
DOMAIN="gui/$(id -u)"

url() { cat "$VAANI_HOME/public-url.txt" 2>/dev/null || echo "(no address yet: starting takes about a minute)"; }

case "${1:-status}" in
  install)
    mkdir -p "$HOME/Library/LaunchAgents" "$VAANI_HOME/logs"
    # Stop a launcher started by hand, so the ports are free.
    pkill -f "tools/vaani-local.sh" 2>/dev/null || true; sleep 2
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$SHESH_DIR/tools/vaani-local.sh</string><string>--service</string></array>
  <key>WorkingDirectory</key><string>$SHESH_DIR</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>$HOME</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$VAANI_HOME/logs/service.log</string>
  <key>StandardErrorPath</key><string>$VAANI_HOME/logs/service.log</string>
</dict></plist>
EOF
    plutil -lint "$PLIST" >/dev/null
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$DOMAIN" "$PLIST"
    echo "Installed. Shesh starts now and at every login. Address in about a minute: tools/shesh-service.sh url"
    echo "Remove with: tools/shesh-service.sh uninstall" ;;
  uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST" "$VAANI_HOME/public-url.txt"
    echo "Stopped and removed $PLIST" ;;
  restart)
    launchctl kickstart -k "$DOMAIN/$LABEL" && echo "Restarting; new address in about a minute: tools/shesh-service.sh url" ;;
  status)
    if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
      echo "Agent: loaded ($(launchctl print "$DOMAIN/$LABEL" | awk -F'= ' '/^\tstate/{print $2; exit}'))"
      curl -fs -m 5 127.0.0.1:${PORT:-3000}/healthz >/dev/null && echo "Shesh: answering on this Mac" || echo "Shesh: not answering yet"
      echo "Public address: $(url)"
    else echo "Agent: not installed (tools/shesh-service.sh install)"; fi ;;
  url) url ;;
  *) echo "usage: $0 install|uninstall|restart|status|url" >&2; exit 2 ;;
esac
