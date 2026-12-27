#!/bin/bash
# Watchdog layanan & status OmniFarm (Offline-Resilient):
# - Status Daya Jetson (Boot, Shutdown bersih, atau Mati Listrik mendadak)
# - Fisik Wi-Fi & Gateway Lokal (tidak tergantung internet)
# - Backend local (8000), Terminal web (7681)
# - Cloudflare Tunnel (diagnostik error lokal dari /tmp/cloudflared.log)
# - Kontroler PLC FX3U Ethernet (192.168.1.10:502)
# - Pencatatan semua insiden ke database lokal SQLite
set -u

STATE_DIR="/var/lib/omnifarm-watchdog"
BOOT_FLAG="/run/omnifarm-watchdog.booted"
CLOUDFLARED_LOG="/tmp/cloudflared.log"
mkdir -p "$STATE_DIR"

log()    { logger -t omnifarm-watchdog -- "$*"; }
notify() { timeout 15 /usr/local/bin/omnifarm-notify.sh "$*" >/dev/null 2>&1 || true; }
now_text() { date "+%d/%m/%Y %H:%M:%S %Z"; }
format_duration() { local s="$1"; printf "%d hari %02d jam %02d menit %02d detik" "$((s/86400))" "$((s%86400/3600))" "$((s%3600/60))" "$((s%60))"; }

# Ambil HTTP code dengan benar. Sebelumnya pola "curl ... || echo 000"
# menghasilkan "000000" saat koneksi gagal.
http_code() {
  local out
  out=$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 4 --max-time 6 "$1" 2>/dev/null)
  [ -z "$out" ] && out="000"
  printf '%s' "$out"
}

bump() {
  local f="$STATE_DIR/$1" n=0
  [ -f "$f" ] && n=$(cat "$f" 2>/dev/null || echo 0)
  n=$((n + 1))
  echo "$n" > "$f"
  echo "$n"
}

reset() { echo 0 > "$STATE_DIR/$1"; }

cooling_down() {
  local name="$1" now last=0
  now=$(date +%s)
  [ -f "$STATE_DIR/$name.restart" ] && last=$(cat "$STATE_DIR/$name.restart" 2>/dev/null || echo 0)
  if [ $((now - last)) -lt 180 ]; then
    return 0
  fi
  echo "$now" > "$STATE_DIR/$name.restart"
  return 1
}

# ---------- 0. Ringkasan Boot Jetson (Deteksi Mati Mendadak vs Restart Bersih) ----------
if [ ! -f "$BOOT_FLAG" ]; then
  # Tunggu stabilisasi lokal hingga 12 detik
  for attempt in $(seq 1 6); do
    ip=$(ip -4 -o addr show wlan0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1)
    backend=$(http_code "http://127.0.0.1:8000/health")
    if [ -n "$ip" ] && [ "$backend" = "200" ]; then
      break
    fi
    sleep 2
  done

  ssid=$(iwgetid -r 2>/dev/null || echo "Tidak tersambung")
  ip_wlan=$(ip -4 -o addr show wlan0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1 || echo "Tidak ada")
  ip_eth=$(ip -4 -o addr show eth0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1 || echo "Tidak ada")
  backend=$(http_code "http://127.0.0.1:8000/api/state")
  frontend=$(http_code "http://127.0.0.1:8000/")
  ready=$(http_code "http://127.0.0.1:20241/ready")

  # Cek status PLC saat boot
  plc_resp=$(curl -s --connect-timeout 2 --max-time 3 http://127.0.0.1:8000/api/plc-status 2>/dev/null || echo "")
  plc_txt="🔴 Terputus"
  case "$plc_resp" in
    *'"connected":true'*) plc_txt="✅ Terhubung (192.168.1.10:502)" ;;
  esac

  prev="Boot pertama perangkat."
  last_seen=$(cat "$STATE_DIR/last_seen" 2>/dev/null || echo 0)
  clean_stop=$(cat "$STATE_DIR/last_clean_shutdown" 2>/dev/null || echo 0)
  case "$last_seen" in ''|*[!0-9]*) last_seen=0 ;; esac
  case "$clean_stop" in ''|*[!0-9]*) clean_stop=0 ;; esac

  gap=0
  if [ "$clean_stop" -gt 0 ] && [ "$clean_stop" -ge "$last_seen" ]; then
    gap=$(( $(date +%s) - clean_stop ))
    prev="Jetson dimatikan/restart terencana pada: $(date -d "@$clean_stop" "+%d/%m/%Y %H:%M:%S %Z").
Jeda offline: $(format_duration "$gap")."
    /usr/local/bin/omnifarm-event.py record \
      --cat JETSON --type BOOT --status RECOVER \
      --title "Jetson Menyala (Restart Bersih)" \
      --details "Uptime pulih setelah restart terencana (Jeda: $(format_duration "$gap"))" \
      --dur "$gap" >/dev/null 2>&1 || true

  elif [ "$last_seen" -gt 0 ]; then
    gap=$(( $(date +%s) - last_seen ))
    prev="⚠️ JETSON MATI MENDADAK (Mati Listrik / Hang).
Terakhir terpantau aktif: $(date -d "@$last_seen" "+%d/%m/%Y %H:%M:%S %Z").
Perangkat tidak melalui proses shutdown bersih.
Perkiraan durasi mati listrik: $(format_duration "$gap")."
    /usr/local/bin/omnifarm-event.py record \
      --cat JETSON --type POWER_LOSS --status ALERT \
      --title "Jetson Mati Mendadak (Mati Listrik/Crash)" \
      --details "Perangkat berhenti melapor pada $(date -d "@$last_seen" '+%d/%m %H:%M:%S') tanpa shutdown terencana." \
      --dur "$gap" >/dev/null 2>&1 || true
  fi

  notify "🟢 JETSON MENYALA & AKTIF KEMBALI
Waktu terdeteksi: $(now_text)

$prev

• Wi-Fi: ${ssid} (IP: ${ip_wlan})
• PLC FX3U: ${plc_txt} (IP eth0: ${ip_eth})
• Layanan Web: Frontend HTTP ${frontend} | Backend HTTP ${backend}
• Cloudflare Tunnel: HTTP ${ready} (200 = Siap)
• Web Publik: https://omnifarm.site

Ketik /status pada bot Telegram untuk memeriksa kondisi terkini."

  touch "$BOOT_FLAG"
fi

# ---------- 1. Status Fisik Wi-Fi & Gateway (Lokal - Tanpa Tergantung Internet) ----------
wlan_state="down"
if [ -f "/sys/class/net/wlan0/operstate" ]; then
  wlan_state=$(cat /sys/class/net/wlan0/operstate 2>/dev/null || echo "down")
fi

ip_wlan=$(ip -4 -o addr show wlan0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1 || echo "")
gw=$(ip route show default dev wlan0 2>/dev/null | awk '{print $3}' | head -1 || echo "")

# Cek apakah gateway lokal merespons (ping lokal 0.5s)
gw_ok=0
if [ -n "$gw" ] && ping -c 1 -W 1 "$gw" >/dev/null 2>&1; then
  gw_ok=1
fi

# Cek akses internet luar
net_ok=$(http_code "http://connectivitycheck.gstatic.com/generate_204")
is_online=0
if [ "$net_ok" = "204" ] || ping -c 1 -W 1 1.1.1.1 >/dev/null 2>&1; then
  is_online=1
fi

if [ "$wlan_state" != "up" ] || [ -z "$ip_wlan" ]; then
  n=$(bump wifi_link)
  log "Wi-Fi link down (operstate: $wlan_state, gagal: $n)"
  if [ "$n" -ge 2 ] && [ ! -f "$STATE_DIR/wifi.incident" ]; then
    date +%s > "$STATE_DIR/wifi.incident"
    /usr/local/bin/omnifarm-event.py record \
      --cat WIFI --type DISCONNECT --status ALERT \
      --title "Wi-Fi Terputus dari Access Point" \
      --details "Antena wlan0 terputus dari jaringan Wi-Fi lokal." \
      --notify >/dev/null 2>&1 || true
  fi
else
  reset wifi_link
  if [ -f "$STATE_DIR/wifi.incident" ]; then
    st=$(cat "$STATE_DIR/wifi.incident" 2>/dev/null || date +%s)
    dur=$(( $(date +%s) - st ))
    rm -f "$STATE_DIR/wifi.incident"
    prev_ip=$(cat "$STATE_DIR/last_ip" 2>/dev/null || echo "")
    if [ -n "$ip_wlan" ] && [ -n "$prev_ip" ] && [ "$ip_wlan" != "$prev_ip" ]; then
      /usr/local/bin/omnifarm-event.py record \
        --cat WIFI --type IP_CHANGE --status INFO \
        --title "Alamat IP Wi-Fi Berubah" \
        --details "IP Jetson berubah dari ${prev_ip} ke ${ip_wlan}." \
        --notify >/dev/null 2>&1 || true
    fi
    [ -n "$ip_wlan" ] && echo "$ip_wlan" > "$STATE_DIR/last_ip"
    /usr/local/bin/omnifarm-event.py record \
      --cat WIFI --type CONNECT --status RECOVER \
      --title "Wi-Fi Tersambung Kembali" \
      --details "SSID: $(iwgetid -r 2>/dev/null || echo 'Wi-Fi') | IP: ${ip_wlan}" \
      --dur "$dur" \
      --notify >/dev/null 2>&1 || true
  fi
fi

# ---------- 2. Status Backend Lokal (Port 8000) ----------
code=$(http_code "http://127.0.0.1:8000/health")
if [ "$code" = "200" ]; then
  reset backend
  if [ -f "$STATE_DIR/backend.incident" ]; then
    st=$(cat "$STATE_DIR/backend.incident" 2>/dev/null || date +%s)
    dur=$(( $(date +%s) - st ))
    rm -f "$STATE_DIR/backend.incident"
    /usr/local/bin/omnifarm-event.py record \
      --cat SERVICE --type BACKEND_ONLINE --status RECOVER \
      --title "Backend OmniFarm Pulih" \
      --details "Layanan web backend lokal kembali merespons normal (HTTP 200)." \
      --dur "$dur" \
      --notify >/dev/null 2>&1 || true
  fi
else
  n=$(bump backend)
  log "backend HTTP $code (gagal: $n)"
  if [ "$n" -ge 3 ] && ! cooling_down backend; then
    log "MERESTART omnifarm.service"
    date +%s > "$STATE_DIR/backend.incident"
    /usr/local/bin/omnifarm-event.py record \
      --cat SERVICE --type BACKEND_DOWN --status ALERT \
      --title "Backend OmniFarm Tidak Merespons" \
      --details "HTTP code: $code. Restart otomatis omnifarm.service dijalankan." \
      --notify >/dev/null 2>&1 || true
    systemctl restart omnifarm.service
    reset backend
  fi
fi

# ---------- 3. Status Terminal Web Lokal (Port 7681) ----------
code=$(http_code "http://127.0.0.1:7681/")
if [ "$code" = "401" ] || [ "$code" = "200" ]; then
  reset terminal
  if [ -f "$STATE_DIR/terminal.incident" ]; then
    st=$(cat "$STATE_DIR/terminal.incident" 2>/dev/null || date +%s)
    dur=$(( $(date +%s) - st ))
    rm -f "$STATE_DIR/terminal.incident"
    /usr/local/bin/omnifarm-event.py record \
      --cat SERVICE --type TERMINAL_ONLINE --status RECOVER \
      --title "Terminal Web Kembali Normal" \
      --details "Port 7681 merespons normal." \
      --dur "$dur" \
      --notify >/dev/null 2>&1 || true
  fi
else
  n=$(bump terminal)
  log "terminal HTTP $code (gagal: $n)"
  if [ "$n" -ge 3 ] && ! cooling_down terminal; then
    date +%s > "$STATE_DIR/terminal.incident"
    /usr/local/bin/omnifarm-event.py record \
      --cat SERVICE --type TERMINAL_DOWN --status ALERT \
      --title "Terminal Web Tidak Merespons" \
      --details "HTTP code: $code. Restart otomatis dijalankan." \
      --notify >/dev/null 2>&1 || true
    systemctl restart omnifarm-terminal.service
    reset terminal
  fi
fi

# ---------- 4. Status PLC FX3U Ethernet (192.168.1.10:502) ----------
plc_resp=$(curl -s --connect-timeout 2 --max-time 3 http://127.0.0.1:8000/api/plc-status 2>/dev/null || echo "")
case "$plc_resp" in
  *'"connected":true'*)
    reset plc
    if [ -f "$STATE_DIR/plc.incident" ]; then
      st=$(cat "$STATE_DIR/plc.incident" 2>/dev/null || date +%s)
      dur=$(( $(date +%s) - st ))
      rm -f "$STATE_DIR/plc.incident"
      /usr/local/bin/omnifarm-event.py record \
        --cat PLC --type ONLINE --status RECOVER \
        --title "Kontroler PLC FX3U Kembali Terhubung" \
        --details "Komunikasi Modbus TCP ke 192.168.1.10:502 pulih." \
        --dur "$dur" \
        --notify >/dev/null 2>&1 || true
    fi
    ;;
  *'"connected":false'*)
    n=$(bump plc)
    log "PLC FX3U disconnected (gagal: $n)"
    if [ "$n" -ge 2 ] && [ ! -f "$STATE_DIR/plc.incident" ]; then
      date +%s > "$STATE_DIR/plc.incident"
      /usr/local/bin/omnifarm-event.py record \
        --cat PLC --type OFFLINE --status ALERT \
        --title "Kontroler PLC FX3U Terputus" \
        --details "Modbus TCP (192.168.1.10:502) tidak merespons. Periksa kabel eth0 atau power PLC." \
        --notify >/dev/null 2>&1 || true
    fi
    ;;
esac

# ---------- 5. Status Cloudflare Tunnel (Diagnostik Error Lokal) ----------
ready=$(http_code "http://127.0.0.1:20241/ready")
tpid=$(pgrep -x cloudflared 2>/dev/null | head -1)

if [ "$ready" = "200" ] && [ -n "$tpid" ]; then
  reset tunnel
  if [ -f "$STATE_DIR/tunnel.incident" ]; then
    st=$(cat "$STATE_DIR/tunnel.incident" 2>/dev/null || date +%s)
    dur=$(( $(date +%s) - st ))
    rm -f "$STATE_DIR/tunnel.incident"
    /usr/local/bin/omnifarm-event.py record \
      --cat TUNNEL --type ONLINE --status RECOVER \
      --title "Cloudflare Tunnel Kembali Terhubung" \
      --details "Domain https://omnifarm.site aktif kembali." \
      --dur "$dur" \
      --notify >/dev/null 2>&1 || true
  fi
else
  # Hanya re-trigger alert tunnel jika fisik Wi-Fi & gateway lokal sebenarnya aktif
  if [ "$wlan_state" = "up" ] && [ "$gw_ok" -eq 1 ]; then
    n=$(bump tunnel)
    log "tunnel down ready=$ready pid=${tpid:-none} (gagal: $n)"
    backend_now=$(http_code "http://127.0.0.1:8000/health")
    if [ "$n" -ge 3 ] && [ "$backend_now" = "200" ] && ! cooling_down tunnel; then
      # Ambil error terakhir dari log lokal cloudflared
      last_err="Metrics tidak merespons"
      if [ -f "$CLOUDFLARED_LOG" ]; then
        matched=$(grep -iE '"error"|"level":"error"' "$CLOUDFLARED_LOG" 2>/dev/null | tail -1 | grep -o '"message":"[^"]*"' | cut -d'"' -f4 || echo "")
        [ -n "$matched" ] && last_err="$matched"
      fi

      date +%s > "$STATE_DIR/tunnel.incident"
      /usr/local/bin/omnifarm-event.py record \
        --cat TUNNEL --type ERROR --status ALERT \
        --title "Cloudflare Tunnel Mengalami Gangguan" \
        --details "Status: ready=$ready. Error: $last_err. Mencoba restart proses tunnel..." \
        --notify >/dev/null 2>&1 || true

      pkill -x cloudflared 2>/dev/null || true
      reset tunnel
    fi
  fi
fi

date +%s > "$STATE_DIR/last_seen"
exit 0
