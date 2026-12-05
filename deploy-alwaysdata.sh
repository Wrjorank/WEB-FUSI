#!/bin/sh
# jalankan lewat ssh di alwaysdata:
#   git clone https://github.com/Wrjorank/WEB-FUSI.git ~/WEB-FUSI && sh ~/WEB-FUSI/deploy-alwaysdata.sh
# update berikutnya cukup: sh ~/WEB-FUSI/deploy-alwaysdata.sh
set -e
cd "$(dirname "$0")"

git pull --ff-only || true
composer install --no-dev --optimize-autoloader --no-interaction

if [ ! -f .env ]; then
  cp .env.example .env
  php artisan key:generate --force
  sed -i \
    -e 's/^APP_ENV=.*/APP_ENV=production/' \
    -e 's/^APP_DEBUG=.*/APP_DEBUG=false/' \
    -e 's/^SESSION_DRIVER=.*/SESSION_DRIVER=file/' \
    -e 's/^CACHE_STORE=.*/CACHE_STORE=file/' \
    -e 's/^QUEUE_CONNECTION=.*/QUEUE_CONNECTION=sync/' \
    .env
  grep -q '^PYTHON_BIN=' .env || echo 'PYTHON_BIN=python3' >> .env
  echo ">> isi GEMINI_API_KEY di ~/WEB-FUSI/.env (nano .env), lalu jalankan script ini lagi"
fi

chmod -R u+rwX storage bootstrap/cache
php artisan config:cache
php artisan route:cache
php artisan view:clear

# cek cepat: solver python jalan?
python3 -c "import json; json.load(open('pyton-ai/data/combat_db.json'))" && echo ">> python ok"
du -sh . 2>/dev/null | sed 's/^/>> ukuran: /'
echo ">> selesai. buka https://<akun>.alwaysdata.net/app/"
