# jalankan semuanya sekaligus: .env, composer, python venv, node 22, npm, build,
# backend laravel (8000) + frontend angular live-reload (4200), lalu buka browser.
# pakai: klik dua kali start.bat
param([int]$Port = 8000, [int]$UiPort = 4200)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$root = $PSScriptRoot

function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }

# --- php -------------------------------------------------------------------
$php = Get-ChildItem 'C:\laragon\bin\php' -Directory -Filter 'php-8.*' -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'php.exe' } |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $php) { throw 'PHP 8 Laragon tidak ditemukan di C:\laragon\bin\php' }
Write-Host "php: $php"

Step '.env'
if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
  Write-Host 'isi GEMINI_API_KEY di .env untuk fitur AI' -ForegroundColor Yellow
}

Step 'composer'
if (-not (Test-Path vendor\autoload.php)) {
  & $php C:\laragon\bin\composer\composer.phar install --no-interaction
}
if (-not (Select-String -Path .env -Pattern '^APP_KEY=.+' -Quiet)) { & $php artisan key:generate --force }

# --- python ----------------------------------------------------------------
Step 'python venv'
if (-not (Test-Path .venv\Scripts\python.exe)) {
  $py = Get-ChildItem 'C:\laragon\bin\python' -Recurse -Filter python.exe -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
  if (-not $py) { throw 'Python Laragon tidak ditemukan' }
  & $py -m venv .venv
}
& .venv\Scripts\python.exe -m pip install -q -r requirements.txt

# --- node 22 portable (disimpan permanen di tools\node) ----------------------
Step 'node 22'
$nodeDir = Join-Path $root 'tools\node'
if (-not (Test-Path "$nodeDir\node.exe")) {
  $ver = 'v22.23.5'
  $zip = Join-Path $env:TEMP "node-$ver.zip"
  Write-Host "mengunduh node $ver ..."
  Invoke-WebRequest "https://nodejs.org/dist/$ver/node-$ver-win-x64.zip" -OutFile $zip -UseBasicParsing
  $tmp = Join-Path $env:TEMP "node-$ver-x"
  Expand-Archive $zip $tmp -Force
  New-Item -ItemType Directory -Force (Split-Path $nodeDir) | Out-Null
  Move-Item (Join-Path $tmp "node-$ver-win-x64") $nodeDir
  Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
$env:PATH = "$nodeDir;$env:PATH"
Write-Host "node: $(& "$nodeDir\node.exe" -v)"

# --- frontend --------------------------------------------------------------
Step 'frontend: npm install + build'
Push-Location frontend
if (-not (Test-Path node_modules\@angular\cli)) { & "$nodeDir\npm.cmd" install }
& "$nodeDir\node.exe" node_modules/@angular/cli/bin/ng.js build
if ($LASTEXITCODE) { Pop-Location; throw 'build angular gagal' }
Pop-Location

# --- jalankan --------------------------------------------------------------
Step 'menyalakan server'
$backend = Start-Process powershell -PassThru -ArgumentList '-NoExit', '-Command',
  "`$host.UI.RawUI.WindowTitle='FUSI backend :$Port'; Set-Location '$root'; & '$php' artisan serve --port=$Port"
$frontend = Start-Process powershell -PassThru -ArgumentList '-NoExit', '-Command',
  "`$host.UI.RawUI.WindowTitle='FUSI frontend :$UiPort'; `$env:PATH='$nodeDir;'+`$env:PATH; Set-Location '$root\frontend'; node node_modules/@angular/cli/bin/ng.js serve --port $UiPort"

# tunggu frontend siap lalu buka browser
$url = "http://127.0.0.1:$UiPort/"
for ($i = 0; $i -lt 90; $i++) {
  try { Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep 1 }
}
Start-Process $url

Write-Host "`nsiap:" -ForegroundColor Green
Write-Host "  dev (live reload) : $url"
Write-Host "  hasil build       : http://127.0.0.1:$Port/app/"
Write-Host "`ntekan Enter di sini untuk mematikan semua server." -ForegroundColor Yellow
Read-Host | Out-Null
foreach ($p in $backend, $frontend) { taskkill /PID $p.Id /T /F 2>$null | Out-Null }
Write-Host 'semua server dimatikan.'
