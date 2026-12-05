<?php

namespace App\Services;

use Illuminate\Support\Facades\File;
use RuntimeException;
use Symfony\Component\Process\Process;

/**
 * Pembungkus tunggal untuk solver Python.
 *
 * Semua pemanggil (halaman Blade lama, API Angular) lewat sini supaya perakitan
 * argumen dan penanganan lingkungan tidak ditulis dua kali lalu menyimpang.
 */
class FusionPlanner
{
    public const MAX_SKILLS = 8;

    /** @return array{personas: array, skills: array} */
    public function catalog(): array
    {
        $path = base_path('pyton-ai/data/combat_db.json');

        if (! File::exists($path)) {
            throw new RuntimeException(
                'pyton-ai/data/combat_db.json tidak ada — jalankan `node export-db.js`.'
            );
        }

        $db = json_decode(File::get($path), true, flags: JSON_THROW_ON_ERROR);

        // stat & afinitas dari export_persona_stats.py; opsional
        $statsPath = base_path('pyton-ai/data/persona_stats.json');
        $stats = File::exists($statsPath) ? json_decode(File::get($statsPath), true) : [];

        // Semua persona ditampilkan, termasuk yang tidak bisa jadi hasil fusi.
        // Menyembunyikannya membuat nama seperti Arahabaki lenyap tanpa sebab.
        $personas = collect($db['personas'])->map(function (array $p) use ($stats): array {
            $unlock = $p['unlock'] ?? '';
            $reward = preg_match('/Rank 10|Max/', $unlock) === 1;
            $dlc    = str_contains($unlock, 'DLC');
            $party  = str_contains($unlock, 'initial persona');

            return [
                'name'       => $p['name'],
                'level'      => $p['level'],
                'arcana'     => $p['arcana'],
                'inherits'   => $p['inherits'] ?? null,
                'unlock'     => $unlock,
                'reward'     => $reward,
                'selectable' => ! $party && ! $dlc,
                'note'       => match (true) {
                    $party  => 'Party persona — never fusable',
                    $dlc    => 'DLC',
                    $reward => 'Social Link reward — needs a maxed link',
                    default => null,
                },
                'stats'   => isset($stats[$p['name']])
                    ? array_intersect_key($stats[$p['name']], array_flip(['st', 'ma', 'en', 'ag', 'lu']))
                    : null,
                'res'     => (object) ($stats[$p['name']]['res'] ?? []),
                'innate'  => $p['innate'] ?? [],
                'learned' => collect($p['learned'] ?? [])
                    ->filter(fn ($x) => is_int($x['level']))
                    ->values()->all(),
            ];
        })->sortBy('name')->values()->all();

        // deskripsi dari export_skill_info.py; opsional, hanya untuk tooltip
        $infoPath = base_path('pyton-ai/data/skill_info.json');
        $info = File::exists($infoPath) ? json_decode(File::get($infoPath), true) : [];

        $skills = collect($db['skills'])->map(fn (array $s, string $name): array => [
            'name'    => $name,
            'element' => $s['elem'] ?? null,
            'rank'    => $s['rank'] ?? null,
            // col === null berarti skill ini tidak bisa diwariskan sama sekali.
            'inheritable' => ($s['col'] ?? null) !== null,
            'desc'    => $info[$name]['desc'] ?? null,
            'cost'    => $info[$name]['cost'] ?? null,
            'target'  => $info[$name]['target'] ?? null,
            'power'   => $info[$name]['power'] ?? null,
            'hits'    => $info[$name]['hits'] ?? null,
        ])->sortBy('name')->values()->all();

        return ['personas' => $personas, 'skills' => $skills];
    }

    /**
     * @param  array{persona:string, mc:int, skills:array<string>, fast?:bool,
     *               leafdepth?:int, expandAll?:bool, unlocked?:bool}  $req
     */
    public function plan(array $req): array
    {
        $python = config('fusion.python');

        // Jalur absolut boleh dicek; nama perintah seperti `python3` diserahkan
        // ke PATH — memeriksanya dengan File::exists() akan salah menolak.
        if (str_contains($python, DIRECTORY_SEPARATOR) && ! File::exists($python)) {
            throw new RuntimeException("Python tidak ditemukan di {$python}. Setel PYTHON_BIN di .env.");
        }

        $cmd = [
            $python,
            base_path('pyton-ai/src/predict.py'),
            '--persona', $req['persona'],
            '--mc', (string) $req['mc'],
            '--leafdepth', (string) ($req['leafdepth'] ?? 20),
            '--json',
        ];

        // Layer Random Forest hanya mengurutkan kandidat pencarian; rencana dan
        // biayanya identik tanpa itu, cuma beberapa detik lebih cepat.
        if ($req['fast'] ?? config('fusion.fast_default')) {
            $cmd[] = '--no-rf';
        }
        if ($req['expandAll'] ?? false) {
            $cmd[] = '--expand-all';
        }
        if ($req['unlocked'] ?? false) {
            $cmd[] = '--unlocked';
        }

        $cmd[] = '--skills';
        $cmd = array_merge($cmd, array_values($req['skills']));

        $process = new Process($cmd, base_path(), $this->childEnv());
        $process->setTimeout(config('fusion.timeout'));
        $process->run();

        if (! $process->isSuccessful()) {
            throw new RuntimeException(
                trim($process->getErrorOutput()) ?: 'Proses Python gagal tanpa pesan.'
            );
        }

        $out = $process->getOutput();
        $decoded = json_decode($out, true);

        if (json_last_error() !== JSON_ERROR_NONE) {
            throw new RuntimeException(
                'Solver mengembalikan keluaran non-JSON: '.mb_substr($out, 0, 300)
            );
        }

        return $decoded;
    }

    /** @return array{persona?:string, mc?:?int, skills?:array, reason?:string, dropped?:array, error?:string} */
    public function interpret(string $prompt, ?int $mc = null, bool $unlocked = false): array
    {
        $cmd = [config('fusion.python'), base_path('pyton-ai/src/ask_ai.py'), '--prompt', $prompt];
        if ($mc !== null) {
            array_push($cmd, '--mc', (string) $mc);
        }
        if ($unlocked) {
            $cmd[] = '--unlocked';
        }

        $process = new Process($cmd, base_path(), $this->childEnv());
        $process->setTimeout(config('fusion.ai_timeout'));
        $process->run();

        $decoded = json_decode($process->getOutput(), true);
        if (! $process->isSuccessful() || ! is_array($decoded)) {
            throw new RuntimeException(trim($process->getErrorOutput()) ?: 'ask_ai.py gagal tanpa pesan.');
        }

        return $decoded;
    }

    /**
     * Di Windows, `joblib` menarik `asyncio` yang butuh Winsock. Kalau
     * SystemRoot/SystemDrive tidak ikut diwariskan ke proses anak, import-nya
     * mati dengan WinError 10106 — hanya di jalur RF, jadi gampang terlewat.
     */
    private function childEnv(): array
    {
        $env = [
            'PYTHONIOENCODING'        => 'utf-8',
            'PYTHONWARNINGS'          => 'ignore',
            'PYTHONDONTWRITEBYTECODE' => '1',
        ];

        foreach (['SystemRoot', 'SystemDrive', 'TEMP', 'TMP', 'PATH', 'PATHEXT', 'NUMBER_OF_PROCESSORS',
                  'USERPROFILE', 'HOME', 'APPDATA'] as $key) {
            $value = getenv($key) ?: ($_SERVER[$key] ?? null);
            if ($value !== null && $value !== false) {
                $env[$key] = $value;
            }
        }

        foreach (['GEMINI_API_KEY' => 'key', 'GEMINI_MODEL' => 'model'] as $var => $key) {
            if ($value = config("fusion.gemini.$key")) {
                $env[$var] = $value;
            }
        }

        return $env;
    }
}
