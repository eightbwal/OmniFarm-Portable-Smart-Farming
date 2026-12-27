import os
import shutil
import subprocess
import threading
import time
from notifier import record_event

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(BASE_DIR, ".."))
URL_FILE = os.path.join(PROJECT_DIR, "public_url.txt")
LOG_FILE = "/tmp/cloudflared.log"
TUNNEL_NAME = "omnifarm"
TUNNEL_ID = os.getenv("OMNIFARM_TUNNEL_ID", "YOUR_CLOUDFLARE_TUNNEL_ID")
HOSTNAME = "omnifarm.site"
CONFIG_FILE = "/home/farming/.cloudflared/config.yml"

_tunnel_proc = None
_monitor_thread = None
_stop_event = threading.Event()


def get_tunnel_url() -> str:
    return f"https://{HOSTNAME}"


def _run_tunnel_loop(port: int = 8000):
    global _tunnel_proc
    bin_path = shutil.which("cloudflared") or "/usr/local/bin/cloudflared"

    if not os.path.isfile(bin_path):
        print(f"[TUNNEL] cloudflared tidak ditemukan di {bin_path}")
        return
    if not os.path.isfile(CONFIG_FILE):
        print(f"[TUNNEL] Konfigurasi tidak ditemukan: {CONFIG_FILE}")
        return

    restart_delay = 4
    while not _stop_event.is_set():
        run_started = time.time()
        cmd = [
            bin_path, "tunnel",
            "--config", CONFIG_FILE,
            "--logfile", LOG_FILE,
            "--no-prechecks",
            "--no-autoupdate",
            "--edge-ip-version", "4",
            "--protocol", "auto",
            "--metrics", "127.0.0.1:20241",
            "run", TUNNEL_ID
        ]
        print(f"[TUNNEL] Menghubungkan Tunnel {TUNNEL_NAME} ke {HOSTNAME}...")
        try:
            _tunnel_proc = subprocess.Popen(
                cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
            )
            unhealthy_counter = 0
            was_unhealthy = False
            first_check = True

            while not _stop_event.is_set() and _tunnel_proc.poll() is None:
                time.sleep(3)
                # Health check via cloudflared metrics
                try:
                    import urllib.request
                    req = urllib.request.Request("http://127.0.0.1:20241/ready")
                    with urllib.request.urlopen(req, timeout=3) as resp:
                        if resp.status == 200:
                            if was_unhealthy:
                                was_unhealthy = False
                                record_event(
                                    category="TUNNEL",
                                    event_type="ONLINE",
                                    status="RECOVER",
                                    title="Cloudflare Tunnel Online",
                                    details=f"Domain https://{HOSTNAME} pulih dan dapat diakses dari internet.",
                                    notify=True
                                )
                            unhealthy_counter = 0
                        else:
                            unhealthy_counter += 1
                except Exception:
                    unhealthy_counter += 1

                # Jika tunnel tidak sehat > 21 detik, periksa apakah internet sebenarnya aktif
                if unhealthy_counter >= 7:
                    was_unhealthy = True
                    internet_up = False
                    try:
                        import urllib.request
                        req2 = urllib.request.Request("http://connectivitycheck.gstatic.com/generate_204")
                        with urllib.request.urlopen(req2, timeout=3) as resp2:
                            if resp2.status == 204:
                                internet_up = True
                    except Exception:
                        pass

                    if internet_up:
                        print(f"[TUNNEL] Cloudflared tidak merespons ({unhealthy_counter}x) saat internet normal. Memulai ulang tunnel...")
                        record_event(
                            category="TUNNEL",
                            event_type="RESTART",
                            status="ALERT",
                            title="Cloudflare Tunnel Mengalami Gangguan",
                            details=f"Domain https://{HOSTNAME} tidak merespons metriks ({unhealthy_counter}x). Restart otomatis cloudflared dijalankan.",
                            notify=True
                        )
                        try:
                            _tunnel_proc.terminate()
                            _tunnel_proc.wait(timeout=5)
                        except Exception:
                            try:
                                _tunnel_proc.kill()
                            except Exception:
                                pass
                        unhealthy_counter = 0
                        break

            if _stop_event.is_set():
                break
            ran_for = time.time() - run_started
            if ran_for >= 60:
                restart_delay = 4
            print(f"[TUNNEL] Tunnel berhenti (exit code {_tunnel_proc.returncode if _tunnel_proc else 'N/A'}); mencoba lagi dalam {restart_delay}s.")
        except Exception as e:
            print(f"[TUNNEL] Gagal menjalankan cloudflared: {e}")
        # Backoff agar cloudflared tidak dijalankan berulang-ulang terlalu cepat
        # ketika konfigurasi/jaringan sedang bermasalah.
        if _stop_event.wait(restart_delay):
            break
        restart_delay = min(60, restart_delay * 2)


def start_tunnel(port: int = 8000):
    global _monitor_thread
    if _monitor_thread and _monitor_thread.is_alive():
        return

    # Keep the published URL current for the frontend and /api/tunnel-url.
    try:
        with open(URL_FILE, "w") as f:
            f.write(get_tunnel_url() + "\n")
    except OSError as e:
        print(f"[TUNNEL] Gagal menyimpan URL ke {URL_FILE}: {e}")

    _stop_event.clear()
    _monitor_thread = threading.Thread(target=_run_tunnel_loop, args=(port,), daemon=True)
    _monitor_thread.start()


def stop_tunnel():
    _stop_event.set()
    if _tunnel_proc and _tunnel_proc.poll() is None:
        try:
            _tunnel_proc.terminate()
            # Tunggu proses benar-benar keluar supaya port metrics (20241) tidak
            # bentrok ketika backend dijalankan kembali.
            _tunnel_proc.wait(timeout=8)
        except Exception:
            try:
                _tunnel_proc.kill()
            except Exception:
                pass
    if _monitor_thread and _monitor_thread.is_alive():
        _monitor_thread.join(timeout=2)


if __name__ == "__main__":
    start_tunnel(8000)
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        stop_tunnel()
