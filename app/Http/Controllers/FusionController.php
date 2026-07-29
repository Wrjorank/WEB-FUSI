<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;

class FusionController extends Controller
{
    public function index()
    {
        return view('welcome');
    }

    public function getFormData()
    {
        $dbPath = base_path('pyton-ai/data/combat_db.json');
        
        if (!File::exists($dbPath)) {
            return response()->json(['error' => 'Database file not found. Please run export-db.js first.'], 404);
        }

        $json = File::get($dbPath);
        $db = json_decode($json, true);

        // Tampilkan SEMUA persona, jangan disembunyikan — dulu Arahabaki hilang
        // dari daftar tanpa penjelasan apa pun. Yang tidak bisa jadi hasil fusi
        // tetap muncul, cuma diberi penanda; alasannya ada di `note`.
        $personas = collect($db['personas'])->map(function ($p) {
            $unlock = $p['unlock'] ?? '';
            $reward = preg_match('/Rank 10|Max/', $unlock) === 1;
            $dlc    = str_contains($unlock, 'DLC');
            $party  = str_contains($unlock, 'initial persona');

            if ($party)       { $note = 'party persona — never fusable'; }
            elseif ($dlc)     { $note = 'DLC'; }
            elseif ($reward)  { $note = 'Social Link reward — needs max link'; }
            else              { $note = null; }

            return [
                'name'      => $p['name'],
                'level'     => $p['level'],
                'arcana'    => $p['arcana'],
                'unlock'    => $unlock,
                'reward'    => $reward,
                'selectable' => !$party && !$dlc,
                'note'      => $note,
            ];
        })->sortBy('name')->values();

        // Get all skills
        $skills = collect($db['skills'])->keys()->sort()->values();

        return response()->json([
            'personas' => $personas,
            'skills' => $skills
        ]);
    }

    public function predict(Request $request)
    {
        $validated = $request->validate([
            'persona' => 'required|string',
            'mc' => 'required|integer|min:1|max:99',
            'skills' => 'required|array',
            'skills.*' => 'string',
            'leafdepth' => 'sometimes|integer|min:1|max:30',
        ]);

        $pythonScript = base_path('pyton-ai/src/predict.py');
        $pythonExecutable = config('fusion.python');

        // Jalur absolut boleh dicek; nama perintah seperti `python3` diserahkan
        // ke PATH — memeriksanya dengan File::exists() akan salah menolak.
        if (str_contains($pythonExecutable, DIRECTORY_SEPARATOR) && !File::exists($pythonExecutable)) {
            return response()->json([
                'error' => "Python tidak ditemukan di {$pythonExecutable}. Setel PYTHON_BIN di .env."
            ], 500);
        }

        $command = [
            $pythonExecutable,
            $pythonScript,
            '--persona', $validated['persona'],
            '--mc', (string)$validated['mc'],
            '--json',
        ];

        // Layer Random Forest hanya mengurutkan kandidat; mematikannya tidak
        // mengubah kebenaran hasil, cuma jauh lebih cepat untuk request web.
        if ($request->boolean('fast', config('fusion.fast_default'))) {
            $command[] = '--no-rf';
        }

        $command[] = '--leafdepth';
        $command[] = (string)($validated['leafdepth'] ?? 20);

        if ($request->boolean('expand_all')) {
            $command[] = '--expand-all';
        }

        if ($request->boolean('unlocked')) {
            $command[] = '--unlocked';
        }

        $command[] = '--skills';
        $command = array_merge($command, $validated['skills']);

        // Di Windows, `joblib` menarik `asyncio` yang butuh Winsock. Kalau
        // SystemRoot/SystemDrive tidak ikut diwariskan ke proses anak, import-nya
        // mati dengan WinError 10106 — hanya di jalur RF, jadi gampang terlewat.
        $env = [
            'PYTHONIOENCODING' => 'utf-8',
            'PYTHONWARNINGS'   => 'ignore',
            'PYTHONDONTWRITEBYTECODE' => '1',
        ];
        foreach (['SystemRoot', 'SystemDrive', 'TEMP', 'TMP', 'PATH', 'PATHEXT', 'NUMBER_OF_PROCESSORS'] as $k) {
            $v = getenv($k) ?: ($_SERVER[$k] ?? null);
            if ($v !== null && $v !== false) {
                $env[$k] = $v;
            }
        }

        $process = new Process($command, base_path(), $env);

        $process->setTimeout(config('fusion.timeout'));
        $process->run();

        if (!$process->isSuccessful()) {
            return response()->json([
                'error' => 'Python script execution failed.',
                'details' => $process->getErrorOutput()
            ], 500);
        }

        $output = $process->getOutput();
        
        // The output should be JSON. Parse and return it.
        $result = json_decode($output, true);
        
        if (json_last_error() !== JSON_ERROR_NONE) {
            return response()->json([
                'error' => 'Invalid JSON returned from Python script.',
                'raw_output' => $output
            ], 500);
        }

        return response()->json($result);
    }
}
