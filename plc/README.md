# PLC Easycon FX3UE — Program Ladder, Probe, & Referensi Teknis

Folder ini berisi **kode sumber ladder aktif terbaru (`v7`)**, riwayat evolusi (`v1`–`v6`), hasil probe perangkat, dan dokumentasi protokol/pemrograman lengkap dari PLC **Easycon FX3U-32MR** (`192.168.1.10`, TCP `5556`).

- **Ladder Aktif (v7):** [`ladder/easycon_fx3ue_v7_latest.txt`](ladder/easycon_fx3ue_v7_latest.txt)
- **Riwayat v1–v6:** [`ladder/history/`](ladder/history/)
- **Probe Perangkat:** [`captures/easycon_fx3ue_probe_20261216T092945Z.json`](captures/easycon_fx3ue_probe_20261216T092945Z.json)
- **Dokumentasi Teknis (`docs/`):**
  - [`easycon-fx3ue.md`](docs/easycon-fx3ue.md)
  - [`easycon-fx3ue-panduan-edit-efisien.md`](docs/easycon-fx3ue-panduan-edit-efisien.md)
  - [`easycon-fx3ue-program-format.md`](docs/easycon-fx3ue-program-format.md)
  - [`easycon-fx3ue-programming-manual.md`](docs/easycon-fx3ue-programming-manual.md)
  - [`easycon-fx3ue-workflow.md`](docs/easycon-fx3ue-workflow.md)
  - [`protocol-easycon-fx3ue-tcp.md`](docs/protocol-easycon-fx3ue-tcp.md)
- **Pemetaan Register Lengkap:** [`../docs/02-pemetaan-register-plc.md`](../docs/02-pemetaan-register-plc.md)
- **Penjelasan Logika v7:** [`../docs/03-logika-kontrol-plc-ladder.md`](../docs/03-logika-kontrol-plc-ladder.md)

> Backup biner `.bin` dan snapshot `.json` besar dari PLC disimpan lokal di Jetson Nano (`~/openplc/backups/`) dan tidak di-commit ke GitHub.
