# Deploy

Semua sudah siap. Tidak ada langkah manual selain menghubungkan repo.

## Render (paling mudah, gratis)

1. Push repo ini ke GitHub.
2. [dashboard.render.com](https://dashboard.render.com) → **New → Blueprint** → pilih repo.
3. Render membaca [`render.yaml`](render.yaml) dan `APP_KEY` dibuat otomatis.

Selesai. Health check di `/up`.

**Batas free tier:** service tidur setelah ~15 menit nganggur; request pertama
setelah tidur butuh 30–60 detik. RAM 512 MB — cukup, karena image ini tidak
memasang scikit-learn.

## Koyeb / Fly.io / VPS mana pun

Image-nya generik dan membaca `$PORT`:

```bash
docker build -t p3r-fusion .
docker run -p 8080:8080 -e PORT=8080 -e APP_KEY="base64:$(openssl rand -base64 32)" p3r-fusion
```

## Kenapa image-nya kecil

Jalur default **tidak memakai scikit-learn, pandas, numpy, atau joblib.**
`rule_engine.py` dan `fusion_solver.py` hanya memakai `json`, `os`, `re`. Ini
sudah diuji dengan keempat pustaka itu diblokir paksa — solver tetap jalan
dalam 76 ms.

Jadi yang tidak ikut ke image (lihat [`.dockerignore`](.dockerignore)):

| Dikecualikan | Ukuran | Alasan |
|---|---|---|
| `pyton-ai/models/` | 62 MB | layer RF opsional; rencana & biayanya identik tanpanya |
| `pyton-ai/data/train.csv` | 31 MB | hanya untuk melatih ulang |
| `Persona-3-Reload-Fusion-Custom/` | ratusan MB | repo upstream; dua berkas yang dibutuhkan sudah disalin ke `pyton-ai/data/` |

Yang **wajib ikut** dan sudah di-commit:

- `pyton-ai/data/combat_db.json` (324 KB) — seluruh data persona & skill
- `pyton-ai/data/skill_limit.tsv` (78 B) — tabel batas warisan milik game

## Kalau ingin layer Random Forest ikut aktif di produksi

1. Hapus `pyton-ai/models/` dari `.dockerignore` dan `.gitignore`.
2. Tambahkan `scikit-learn`, `pandas`, `numpy`, `joblib` ke `Dockerfile` lewat pip.
3. Setel `FUSION_FAST_DEFAULT=false`.

Konsekuensinya jujur saja: image bertambah ~300 MB dan response naik dari ~1
detik jadi ~5–8 detik, sementara rencana yang dihasilkan **sama persis**. Nilai
RF ada di kualitas keputusan (tie-break donor, urutan skill yang di-drop), bukan
kecepatan. Untuk demo publik, biarkan mati.

Kalau model tidak ikut, judul "Random Forest Predictor" di UI jadi menyesatkan —
yang berjalan adalah rule engine + exact tree search. Ganti judulnya.

## Variabel lingkungan

| Var | Default | Guna |
|---|---|---|
| `PYTHON_BIN` | `python3` (Linux), `.venv/Scripts/python.exe` (Windows) | interpreter solver |
| `FUSION_FAST_DEFAULT` | `true` | lewati layer RF kalau request tidak menyebut `fast` |
| `FUSION_TIMEOUT` | `180` | batas detik proses Python |
| `APP_KEY` | dibuat sementara saat boot | **setel sendiri** kalau nanti pakai sesi |

## Yang belum diuji

Daemon Docker di mesin ini mati, jadi **saya belum pernah menjalankan
`docker build` untuk Dockerfile ini.** Sintaks shell entrypoint sudah dicek
(`sh -n`), akhiran baris sudah dipaksa LF lewat `.gitattributes`, dan jalur
Python sudah diuji tanpa pustaka ilmiah — tapi build-nya sendiri belum terbukti.
Jalankan `docker build -t p3r-fusion .` sekali secara lokal sebelum push.
