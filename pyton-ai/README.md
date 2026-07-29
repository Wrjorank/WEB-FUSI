# P3R Fusion Planner — rule engine + Random Forest

Rencana fusi lengkap **dari nol sampai jadi**: setiap persona yang harus didapat,
setiap fusi, apa yang diwariskan di tiap langkah, grind ke level berapa, dan
verifikasi skill akhir.

## Pembagian tugas

| Komponen | Tugas | Boleh salah? |
|---|---|---|
| `rule_engine.py` | port 1:1 dari `p3r-build.js` / `p3r-solve.js`. Penentu **feasible vs MUSTAHIL**, MC hard cap, tabel inherit, slot math. | Tidak. 0% statistik. |
| `fusion_solver.py` | pencarian pohon bottom-up termemoisasi + cost function asli. Pemilik jawaban. | Tidak. |
| `rf_cost` | mengurutkan kandidat resep & kandidat drop. **Hanya ordering.** | Ya — `--no-rf` harus memberi hasil sama. |
| `rf_feasible` | sanity-check / explainability. Tidak pernah dipakai memutuskan. | Ya. |

Invariannya satu: **RF tidak pernah menentukan valid atau mustahil.** Jalankan
`--no-rf` untuk membuktikan — biaya dan pohonnya identik.

## Pipeline

```bash
node ../export-db.js                    # combat.md → data/combat_db.json
pip install -r requirements.txt

cd src
python generate_dataset.py              # ~87k node → data/train.csv  (~1 menit)
python train_model.py                   # → models/rf_cost, rf_feasible

python predict.py --persona "Parvati" --mc 50 \
  --skills "Diarama" "Mediarama" "Me Patra" "Mabaisudi" \
           "Spirit Drain" "Resist Fire" "Divine Grace" "Drain Ability"
```

Flag berguna: `--no-rf`, `--json`, `--depth/--maxdepth`, `--width`,
`--leafdepth` (seberapa dalam leaf diurai jadi fusi), `--owned "A, B"`,
`--strictinnate`.

## Kenapa datasetnya bukan rumus

Label `cost` **diambil dari exact solver yang benar-benar dijalankan** — setiap
node yang dikunjungi solver direkam beserta biaya subtree termurahnya. Kalau
label dihitung dari rumus tertutup satu kolom, RF cuma menghafal aritmatika dan
semua feature importance-nya jadi nol.

## Catatan MC level

MC = **hard cap mutlak**. Skill yang hanya bisa dipelajari target di atas MC
dilaporkan sebagai perlu-diwariskan atau MUSTAHIL, bukan dianggap gratis.
`p3r-solve.js` melonggarkan ini untuk skill naik-level; di sini tidak.
