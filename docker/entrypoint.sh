#!/bin/sh
set -e

export PORT="${PORT:-8080}"
export APACHE_RUN_USER="${APACHE_RUN_USER:-www-data}"
export APACHE_RUN_GROUP="${APACHE_RUN_GROUP:-www-data}"

# Laravel menolak jalan tanpa APP_KEY. Di platform gratis orang sering lupa
# menyetelnya, jadi buatkan yang sementara daripada meledak dengan 500 buram.
# Kunci ini hilang tiap restart — setel APP_KEY sendiri kalau nanti pakai sesi.
if [ -z "${APP_KEY}" ]; then
  echo "APP_KEY kosong — membuat kunci sementara (setel APP_KEY untuk produksi)." >&2
  APP_KEY="base64:$(head -c 32 /dev/urandom | base64)"
  export APP_KEY
fi

# SQLite bawaan Laravel tidak dipakai fitur fusion sama sekali; datanya dari
# pyton-ai/data/combat_db.json. File ini hanya disiapkan supaya driver bawaan
# tidak menggagalkan boot kalau ada yang menyentuh cache/session database.
if [ "${DB_CONNECTION:-sqlite}" = "sqlite" ]; then
  DB_FILE="${DB_DATABASE:-/var/www/html/database/database.sqlite}"
  [ -f "$DB_FILE" ] || { mkdir -p "$(dirname "$DB_FILE")"; : > "$DB_FILE"; }
  chown www-data:www-data "$DB_FILE" || true
fi

php artisan config:clear >/dev/null 2>&1 || true
php artisan view:clear   >/dev/null 2>&1 || true
php artisan config:cache >/dev/null 2>&1 || true
php artisan route:cache  >/dev/null 2>&1 || true

# Gagal cepat dengan pesan jelas kalau dua berkas wajib itu tidak ikut terkirim.
[ -f /var/www/html/pyton-ai/data/combat_db.json ] \
  || { echo "FATAL: pyton-ai/data/combat_db.json hilang — jalankan 'node export-db.js'." >&2; exit 1; }
command -v "${PYTHON_BIN:-python3}" >/dev/null \
  || { echo "FATAL: ${PYTHON_BIN:-python3} tidak ada di PATH." >&2; exit 1; }

exec apache2-foreground
