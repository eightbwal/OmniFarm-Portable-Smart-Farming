#!/bin/bash
# Reliable, Instant Telegram Delivery with local queue & retry.
# Fully offline-resilient: stores to durable spool and flushes automatically.
set -u
umask 002

CONF="/etc/omnifarm-telegram.conf"
STATE_DIR="/var/lib/omnifarm-notify"
QUEUE_DIR="$STATE_DIR/queue"
FAILED_DIR="$STATE_DIR/failed"
LOCK="$STATE_DIR/send.lock"

mkdir -p "$QUEUE_DIR" "$FAILED_DIR" || exit 1
chown -R root:farming "$STATE_DIR" 2>/dev/null || true
chmod 775 "$STATE_DIR" "$QUEUE_DIR" "$FAILED_DIR" 2>/dev/null || true
chmod g+s "$STATE_DIR" "$QUEUE_DIR" "$FAILED_DIR" 2>/dev/null || true

# Parse command line options
TARGET_CHAT=""
DRAIN_ONLY=0

while [ $# -gt 0 ]; do
  case "$1" in
    --chat-id)
      TARGET_CHAT="${2:-}"
      shift 2
      ;;
    --drain)
      DRAIN_ONLY=1
      shift
      ;;
    *)
      break
      ;;
  esac
done

if [ "$DRAIN_ONLY" -eq 0 ]; then
  MSG="$*"
  [ -n "$MSG" ] || exit 0
  MSG=${MSG:0:4000}
  
  ITEM_FILE="$QUEUE_DIR/$(date +%s%N).msg"
  if [ -n "$TARGET_CHAT" ]; then
    printf 'CHAT:%s\n%s' "$TARGET_CHAT" "$MSG" | base64 -w0 > "$ITEM_FILE"
  else
    printf '%s' "$MSG" | base64 -w0 > "$ITEM_FILE"
  fi
  chmod 664 "$ITEM_FILE" 2>/dev/null || true
  logger -t omnifarm-notify "Notifikasi dicatat di antrean lokal"
fi

[ -r "$CONF" ] || exit 0
. "$CONF" 2>/dev/null || exit 1
[ -n "${TELEGRAM_BOT_TOKEN:-}" ] || exit 1

touch "$LOCK" 2>/dev/null || true
chmod 664 "$LOCK" 2>/dev/null || true
exec 9>"$LOCK"
# Wait up to 2 seconds for lock; if busy, drain timer will handle it soon
flock -w 2 9 || exit 0

send_message() {
  local target="$1" msg="$2" resp ip
  [ -n "$target" ] || target="${TELEGRAM_CHAT_ID:-}"
  [ -n "$target" ] || return 1

  # 1. Direct HTTPS call with Markdown parse_mode
  resp=$(curl -sS --connect-timeout 3 --max-time 8 \
    -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    --data-urlencode "chat_id=${target}" \
    --data-urlencode "text=${msg}" \
    --data-urlencode "parse_mode=Markdown" \
    --data-urlencode "disable_web_page_preview=true" 2>/dev/null) || resp=""

  case "$resp" in
    *'"ok":true'*) return 0 ;;
    *'"can'\''t parse entities"'*)
      # Retry without parse_mode if entity error
      resp=$(curl -sS --connect-timeout 3 --max-time 8 \
        -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
        --data-urlencode "chat_id=${target}" \
        --data-urlencode "text=${msg}" \
        --data-urlencode "disable_web_page_preview=true" 2>/dev/null) || resp=""
      case "$resp" in
        *'"ok":true'*) return 0 ;;
      esac
      ;;
    *'"error_code":400'*|*'"error_code":403'*|*'"error_code":404'*)
      logger -t omnifarm-notify "Telegram pesan ditolak permanen (${resp:0:120})"
      return 2
      ;;
  esac

  # 2. Fallback using DNS-over-HTTPS via 1.1.1.1 if local DNS fails
  ip=$(curl -sS --connect-timeout 2 --max-time 3 \
    --resolve "cloudflare-dns.com:443:1.1.1.1" \
    -H 'accept: application/dns-json' \
    'https://cloudflare-dns.com/dns-query?name=api.telegram.org&type=A' 2>/dev/null \
    | python3 -c 'import sys,json; d=json.load(sys.stdin); print(next((a["data"] for a in d.get("Answer",[]) if a.get("type")==1), ""))' 2>/dev/null) || ip=""

  if [ -n "$ip" ]; then
    resp=$(curl -sS --connect-timeout 3 --max-time 8 \
      --resolve "api.telegram.org:443:${ip}" \
      -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
      --data-urlencode "chat_id=${target}" \
      --data-urlencode "text=${msg}" \
      --data-urlencode "disable_web_page_preview=true" 2>/dev/null) || resp=""
    case "$resp" in
      *'"ok":true'*) return 0 ;;
      *'"error_code":400'*|*'"error_code":403'*|*'"error_code":404'*)
        logger -t omnifarm-notify "Telegram pesan ditolak permanen (${resp:0:120})"
        return 2
        ;;
    esac
  fi

  return 1
}

# Clean old messages over 48 hours
find "$QUEUE_DIR" -type f -name '*.msg' -mmin +2880 -delete 2>/dev/null || true

shopt -s nullglob
queue_items=("$QUEUE_DIR"/*.msg)
if [ ${#queue_items[@]} -eq 0 ]; then
  exit 0
fi
mapfile -t sorted_items < <(printf "%s\n" "${queue_items[@]}" | sort -V)
for item in "${sorted_items[@]}"; do
  [ -f "$item" ] || continue
  case "$item" in
    "$QUEUE_DIR"/*.msg) ;;
    *) continue ;;
  esac
  encoded=$(cat "$item" 2>/dev/null) || { rm -f "$item"; continue; }
  raw=$(printf '%s' "$encoded" | base64 -d 2>/dev/null) || { rm -f "$item"; continue; }
  
  dest=""
  msg_body="$raw"
  if [[ "$raw" =~ ^CHAT:([^\n]+)\n(.*)$ ]]; then
    dest="${BASH_REMATCH[1]}"
    msg_body="${BASH_REMATCH[2]}"
  fi

  send_rc=0
  send_message "$dest" "$msg_body" || send_rc=$?

  if [ "$send_rc" -eq 0 ]; then
    rm -f "$item"
    logger -t omnifarm-notify "Telegram terkirim (item antrean diproses)"
  elif [ "$send_rc" -eq 2 ]; then
    mv -f "$item" "$FAILED_DIR/" 2>/dev/null || rm -f "$item"
  else
    logger -t omnifarm-notify "Telegram sementara gagal; pesan tetap di antrean untuk percobaan ulang"
    exit 1
  fi
done

exit 0
