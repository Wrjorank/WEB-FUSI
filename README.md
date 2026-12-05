# P3R Fusion Planner

Perencana fusi **Persona 3 Reload**: pilih persona dan skill yang kamu mau, lalu web ini menyusun resep fusi lengkap sampai persona itu jadi dengan skill persis seperti yang diminta. Ada juga AI Builder: cukup tulis keinginanmu dalam bahasa sehari-hari.

**Coba langsung: https://p3rfusion.alwaysdata.net/app/**

## Fitur

- **Perencana.** Pilih persona target, level MC, dan sampai 8 skill. Solver mencari resep fusi dengan jumlah fusi paling sedikit, termasuk special fusion (Alice, Thor, dan lainnya) serta persona hadiah Social Link.
- **Pohon fusi.** Hasilnya tampil sebagai pohon bercabang yang menunjukkan bahan tiap fusi dan skill yang diwariskan di setiap langkah. Cabang yang tidak penting bisa dilipat.
- **Status per skill.** Setiap skill ditandai gratis (dipelajari sendiri), warisan (beserta donornya), atau mustahil (beserta alasannya). Keputusan ini datang dari rule engine, bukan tebakan.
- **Hasil akhir.** Simulasi naik level membuktikan susunan skill akhirnya sesuai permintaan, lengkap dengan risiko mutation.
- **AI Builder.** Contoh: *"healer kuat yang tahan dark, MC 60"*. Gemini mengusulkan persona dan skill, rule engine memeriksa setiap skill, dan kalau ada yang mustahil, AI diminta merevisi. Hasilnya bisa langsung dikirim ke Perencana.
- **Info skill.** Arahkan mouse ke nama skill mana pun untuk melihat deskripsi, SP, target, dan power-nya.

## Cara kerja

```
permintaan ──► (AI Builder: Gemini) ──► rule engine ──► solver fusi ──► pohon + verifikasi
                     ▲                      │
                     └──── revisi ◄─────────┘   kalau ada skill yang mustahil
```

- **Rule engine** (`pyton-ai/src/rule_engine.py`): aturan warisan skill P3R, yaitu inherit type, slot warisan, dan level donor.
- **Solver** (`pyton-ai/src/fusion_solver.py`): pencarian exact untuk rencana dengan fusi paling sedikit. Persona dasar diperluas lewat rantai fusi termurah dari persona yang bisa dibeli.
- **Random Forest** (opsional): hanya mengurutkan kandidat donor. Hasil rencananya tetap sama walaupun model ini tidak ada.
- **AI** (`pyton-ai/src/ask_ai.py`): Gemini lewat REST memakai library bawaan Python, dengan cadangan beberapa model kalau satu model sedang penuh.

Data persona dan skill ada di `pyton-ai/data/` (`combat_db.json` dan `skill_info.json`), tanpa database server.

## Teknologi

Laravel 12 (PHP 8.2) · Python 3 (hanya library bawaan) · Angular 20 · Gemini API

## Menjalankan di komputer sendiri (Windows + Laragon)

1. Clone repo ini ke `C:\laragon\www\`.
2. Klik dua kali **`start.bat`**. Script ini menyiapkan `.env`, composer, Python venv, Node 22, dan build frontend, lalu menyalakan server dan membuka browser.
3. Untuk mengaktifkan AI Builder, isi `GEMINI_API_KEY` di `.env`. Key gratis bisa dibuat di https://aistudio.google.com/apikey.

| Alamat | Isi |
|---|---|
| http://127.0.0.1:4200/ | Frontend mode dev (live reload) |
| http://127.0.0.1:8000/app/ | Hasil build |

Untuk mematikan semua server, tekan Enter di jendela `start.bat`.

## Deploy

**alwaysdata (gratis, tanpa kartu kredit).** Masuk lewat SSH, lalu jalankan:

```
git clone https://github.com/Wrjorank/WEB-FUSI.git ~/WEB-FUSI
sh ~/WEB-FUSI/deploy-alwaysdata.sh
```

Setelah itu:

1. Isi `GEMINI_API_KEY` di `~/WEB-FUSI/.env`, lalu jalankan script deploy sekali lagi.
2. Di panel alwaysdata, buka **Web → Sites** dan atur Type **PHP** dengan Root directory `WEB-FUSI/public`.

Untuk update, push ke GitHub lalu jalankan `sh ~/WEB-FUSI/deploy-alwaysdata.sh`.

**Docker / Render.** Sudah tersedia `Dockerfile` dan `render.yaml` (New → Blueprint di Render).

## Catatan

Proyek fan-made untuk belajar, tidak berafiliasi dengan ATLUS/SEGA. Data game berasal dari komunitas.
