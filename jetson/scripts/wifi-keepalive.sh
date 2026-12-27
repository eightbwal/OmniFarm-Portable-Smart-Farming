#!/bin/bash
# Keepalive & auto-recovery Wi-Fi wlan0 (Jetson Nano, driver r8188eu).
#
# Prinsip:
#  - Memprioritaskan UnpadAccess saat wlan0 tidak sedang dipakai.
#  - Membiarkan Wi-Fi lain yang dipilih pengguna tetap tersambung.
#  - JANGAN PERNAH memutuskan/menghubungkan ulang Wi-Fi yang sudah tersambung
#    karena nmcli con up pada koneksi aktif akan memicu deauth ("new-activation").
#  - JANGAN lakukan wifi rescan berkala saat terhubung karena r8188eu mengalami
#    packet drop / stall saat scan channel.
#  - Jika internet putus tetapi link lokal masih hidup, pantau tanpa membuka portal.
#  - Jika wlan0 terhubung ke SSID lain, jangan mengubah atau memutus koneksi itu.
set -u

IFACE="wlan0"
CONN="UnpadAccess"
STATE_DIR="/run/wifi-keepalive"
INCIDENT="/var/lib/omnifarm-events/wifi.incident"
mkdir -p /var/lib/omnifarm-events
LOCK_FILE="/run/wifi-keepalive.lock"
mkdir -p "$STATE_DIR"

# Cegah instance ganda
touch "$LOCK_FILE" 2>/dev/null || true
exec 9<"$LOCK_FILE"
if ! flock -n 9; then
  exit 0
fi

log()    { logger -t wifi-keepalive -- "$*"; }
notify() { timeout 12 /usr/local/bin/omnifarm-notify.sh "$*" >/dev/null 2>&1 || true; }

read_int() {
  local f="$STATE_DIR/$1" v=0
  [ -f "$f" ] && v=$(cat "$f" 2>/dev/null || echo 0)
  case "$v" in ''|*[!0-9]*) v=0 ;; esac
  echo "$v"
}
write_int() { echo "$2" > "$STATE_DIR/$1"; }

current_state() {
  local s
  s=$(nmcli -t -f DEVICE,STATE dev 2>/dev/null | awk -F: -v i="$IFACE" '$1==i {print $2}')
  echo "${s:-missing}"
}

fail_net=$(read_int net)
conn_try=$(read_int connecting)
last_soft=$(read_int last_soft)
last_usb=$(read_int last_usb)
now=$(date +%s)

incident_age() {
  local s
  [ -f "$INCIDENT" ] || { echo 0; return; }
  s=$(cat "$INCIDENT" 2>/dev/null || echo "$now")
  case "$s" in ''|*[!0-9]*) s=$now ;; esac
  echo $(( now - s ))
}

start_incident() {
  [ -f "$INCIDENT" ] && return 0
  date +%s > "$INCIDENT"
  notify "🔴 WIFI / INTERNET BERMASALAH
$*
Mulai terdeteksi: $(date "+%d/%m/%Y %H:%M:%S %Z").
SSID: $(iwgetid -r "$IFACE" 2>/dev/null || echo tidak tersambung); status: $(current_state)."
}

recover_incident() {
  [ -f "$INCIDENT" ] || return 0
  local started dur dur_txt
  started=$(cat "$INCIDENT" 2>/dev/null || echo "$now")
  case "$started" in ''|*[!0-9]*) started=$now ;; esac
  dur=$(( now - started ))
  dur_txt=$(printf "%d hari %02d jam %02d menit %02d detik" "$((dur/86400))" "$((dur%86400/3600))" "$((dur%3600/60))" "$((dur%60))")
  rm -f "$INCIDENT"
  local s_ssid s_ip
  s_ssid=$(iwgetid -r "$IFACE" 2>/dev/null || echo "-")
  s_ip=$(ip -4 -o addr show "$IFACE" 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1)
  notify "🟢 WIFI / INTERNET PULIH
Mulai terdeteksi: $(date -d "@$started" "+%d/%m/%Y %H:%M:%S %Z").
Pulih: $(date "+%d/%m/%Y %H:%M:%S %Z").
Durasi gangguan: ${dur_txt}.
Wi-Fi: ${s_ssid}; IP: ${s_ip:-tanpa IP}; status: $(current_state)."
}

internet_ok() {
  # Uji multi-probe cepat agar tidak salah deteksi
  if ping -I "$IFACE" -c 1 -W 2 1.1.1.1 >/dev/null 2>&1; then
    return 0
  fi
  if ping -I "$IFACE" -c 1 -W 2 8.8.8.8 >/dev/null 2>&1; then
    return 0
  fi
  local code
  code=$(curl -s --interface "$IFACE" --connect-timeout 2 --max-time 3 -o /dev/null -w "%{http_code}" http://connectivitycheck.gstatic.com/generate_204 2>/dev/null || echo "000")
  if [ "$code" = "204" ]; then
    return 0
  fi
  return 1
}

gateway_ok() {
  local gw
  gw=$(ip route show default dev "$IFACE" 2>/dev/null | awk '{print $3}' | head -1)
  [ -n "$gw" ] || return 1
  ping -I "$IFACE" -c 1 -W 2 "$gw" >/dev/null 2>&1
}

soft_reset() {
  log "RESET jaringan (nmcli networking off/on) karena link wifi macet total"
  timeout 15 nmcli networking off >/dev/null 2>&1 || true
  sleep 3
  timeout 20 nmcli networking on >/dev/null 2>&1 || true
  sleep 5
  write_int last_soft "$(date +%s)"
}

usb_reset() {
  local usbpath
  usbpath=$(readlink -f /sys/class/net/"$IFACE"/device/.. 2>/dev/null | xargs -r basename)
  [ -n "$usbpath" ] || usbpath=$(cat "$STATE_DIR/usbpath" 2>/dev/null || echo "1-2.1")
  echo "$usbpath" > "$STATE_DIR/usbpath"
  if [ -w /sys/bus/usb/devices/"$usbpath"/authorized ]; then
    log "RESET adaptor USB Wi-Fi ($usbpath) karena driver macet"
    echo 0 > /sys/bus/usb/devices/"$usbpath"/authorized 2>/dev/null || true
    sleep 3
    echo 1 > /sys/bus/usb/devices/"$usbpath"/authorized 2>/dev/null || true
    sleep 8
    write_int last_usb "$(date +%s)"
  else
    log "tidak bisa reset USB $usbpath (path tidak tersedia)"
  fi
}

# ---------- Persiapan radio & powersave ----------
rfkill list 2>/dev/null | grep -q "Soft blocked: yes" && rfkill unblock wifi 2>/dev/null || true
iwconfig "$IFACE" power off 2>/dev/null || true

current_ssid=$(iwgetid -r "$IFACE" 2>/dev/null || echo "")
state=$(current_state)

# Jika interface aktif tetapi SSID tidak terbaca, jangan menebak bahwa itu
# UnpadAccess dan jangan menjalankan tindakan pemulihan yang bisa memutus Wi-Fi.
if [ "$state" = "connected" ] && [ -z "$current_ssid" ]; then
  log "wlan0 tersambung tetapi SSID tidak terbaca; membiarkan koneksi tanpa perubahan."
  exit 0
fi

# ---------- A. Terhubung ke jaringan Wi-Fi pilihan pengguna ----------
if [ -n "$current_ssid" ] && [ "$current_ssid" != "$CONN" ]; then
  log "Wi-Fi lain aktif ('$current_ssid'); membiarkan koneksi pilihan pengguna tetap berjalan."
  exit 0
fi

# ---------- B. Terhubung ke UnpadAccess ----------
if [ "$current_ssid" = "$CONN" ]; then
  conn_try=0
  if internet_ok; then
    [ "$fail_net" -gt 0 ] && log "internet pulih setelah $fail_net kegagalan"
    fail_net=0
    recover_incident
  else
    fail_net=$((fail_net + 1))
    log "terhubung ke $CONN tetapi internet tertutup/gagal (percobaan: $fail_net)"

    if gateway_ok; then
      # Gateway responsif. Biarkan koneksi aktif dan periksa lagi pada timer berikutnya.
      log "Gateway merespons tetapi internet belum tersedia; koneksi Wi-Fi dibiarkan aktif."
      if [ "$fail_net" -ge 3 ]; then
        start_incident "Internet UnpadAccess belum tersedia; koneksi dipantau dan akan dicoba kembali."
      fi
    else
      # Gateway tidak merespons: link lokal tidak mengirim paket.
      log "Gateway tidak merespons (fail_net=$fail_net)"
      if [ "$fail_net" -ge 2 ]; then
        start_incident "Link Wi-Fi lokal bermasalah (gateway tidak merespons). Pemulihan otomatis dijalankan."
      fi

      age=$(incident_age)
      if [ "$fail_net" -ge 6 ] && [ "$age" -ge 120 ] && [ $((now - last_soft)) -ge 300 ]; then
        soft_reset
        fail_net=0
      elif [ "$fail_net" -ge 10 ] && [ "$age" -ge 300 ] && [ $((now - last_usb)) -ge 600 ]; then
        usb_reset
        fail_net=0
      fi
    fi
  fi

# ---------- C. Sedang proses connecting: jangan ganggu ----------
elif [ "$state" != "disconnected" ] && [ "$state" != "unavailable" ] && [ "$state" != "missing" ]; then
  conn_try=$((conn_try + 1))
  log "wlan0 dalam status '$state' (percobaan $conn_try); menunggu DHCP selesai..."
  if [ "$conn_try" -ge 8 ]; then
    start_incident "Wi-Fi macet pada tahap '$state' lebih dari 2 menit. Menyambung ulang."
    log "connecting macet; memulai ulang koneksi $CONN"
    timeout 20 nmcli connection down "$CONN" >/dev/null 2>&1 || true
    sleep 2
    timeout 40 nmcli connection up "$CONN" >/dev/null 2>&1 || true
    conn_try=0
  fi

# ---------- D. Terputus / tidak ada koneksi aktif ----------
else
  conn_try=0
  fail_net=$((fail_net + 1))
  log "wlan0 state=$state; menghubungkan ke $CONN (percobaan: $fail_net)"

  if [ "$state" = "missing" ]; then
    if [ "$fail_net" -ge 3 ]; then
      start_incident "Adaptor Wi-Fi wlan0 tidak terdeteksi. Reset USB adaptor dijalankan."
    fi
    age=$(incident_age)
    if [ "$age" -ge 60 ] && [ $((now - last_usb)) -ge 600 ]; then
      usb_reset
      fail_net=0
    fi
  else
    # Sambungkan ke UnpadAccess hanya saat wlan0 tidak memakai Wi-Fi lain.
    timeout 40 nmcli connection up "$CONN" >/dev/null 2>&1 || true

    # Jika tersambung, lanjutkan pemantauan pada timer berikutnya.
    state_after=$(current_state)
    ssid_after=$(iwgetid -r "$IFACE" 2>/dev/null || echo "")
    if [ "$state_after" = "connected" ] || [ "$ssid_after" = "$CONN" ]; then
      log "Berhasil terhubung ke $CONN."
      fail_net=0
    fi
  fi
fi

write_int net "$fail_net"
write_int connecting "$conn_try"
exit 0
