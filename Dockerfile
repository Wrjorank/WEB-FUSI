# P3R Fusion Planner — Laravel (PHP) + solver Python.
#
# Solver-nya HANYA memakai pustaka standar Python (json/os/re), jadi image ini
# tidak memasang scikit-learn/pandas/numpy sama sekali. Layer Random Forest
# bersifat opsional dan cuma mengurutkan kandidat — hasil rencananya identik.
# Itu memangkas image dari ~400 MB jadi ~120 MB dan menghapus 62 MB file model.

FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install \
      --no-dev --no-scripts --no-autoloader \
      --prefer-dist --no-interaction --no-progress

# frontend angular -> public/app
FROM node:22-slim AS ui
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npx ng build

# ---------------------------------------------------------------------------
FROM php:8.2-apache

ENV APP_ENV=production \
    APP_DEBUG=false \
    PYTHON_BIN=/opt/venv/bin/python \
    PORT=8080 \
    # Laravel 12 default-nya menaruh session & cache di DATABASE. Aplikasi ini
    # tidak memakai database sama sekali (datanya dari combat_db.json), jadi
    # tabel `sessions` tidak pernah ada dan setiap halaman balas 500. Default
    # ini harus benar di image itu sendiri, bukan cuma di render.yaml.
    SESSION_DRIVER=file \
    CACHE_STORE=file \
    QUEUE_CONNECTION=sync \
    LOG_CHANNEL=stderr

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv \
 && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/venv \
 && /opt/venv/bin/pip install --no-cache-dir google-genai pydantic \
 && a2enmod rewrite

WORKDIR /var/www/html

COPY --from=vendor /app/vendor ./vendor
COPY . .
COPY --from=ui /src/public/app ./public/app

# `composer install` di stage vendor melewati autoloader karena kode aplikasi
# belum ada di sana; sekarang barulah bisa dibangun.
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
RUN composer dump-autoload --no-dev --optimize --no-interaction \
 && rm -f /usr/bin/composer

COPY docker/ports.conf /etc/apache2/ports.conf
COPY docker/vhost.conf /etc/apache2/sites-available/000-default.conf
COPY docker/entrypoint.sh /usr/local/bin/entrypoint
RUN chmod +x /usr/local/bin/entrypoint \
 && chown -R www-data:www-data storage bootstrap/cache \
 && chmod -R ug+rw storage bootstrap/cache \
 # hugging face menjalankan container sebagai uid 1000, bukan root
 && chmod -R a+rwX storage bootstrap/cache database /var/run/apache2 /var/lock/apache2 /var/log/apache2

EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/entrypoint"]
