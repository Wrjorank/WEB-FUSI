<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\FusionPlanner;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;
use Symfony\Component\Process\Exception\ProcessTimedOutException;

class FusionApiController extends Controller
{
    public function __construct(private readonly FusionPlanner $planner) {}

    /** Katalog persona + skill untuk mengisi form. Statis selama data tidak berubah. */
    public function meta(): JsonResponse
    {
        try {
            $catalog = $this->planner->catalog();
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }

        return response()->json([
            'personas'  => $catalog['personas'],
            'skills'    => $catalog['skills'],
            'maxSkills' => FusionPlanner::MAX_SKILLS,
        ])->setMaxAge(3600)->setPublic();
    }

    public function plan(Request $request): JsonResponse
    {
        $data = $request->validate([
            'persona'    => ['required', 'string', 'max:64'],
            'mc'         => ['required', 'integer', 'min:1', 'max:99'],
            'skills'     => ['required', 'array', 'min:1', 'max:'.FusionPlanner::MAX_SKILLS],
            'skills.*'   => ['required', 'string', 'max:64'],
            'fast'       => ['sometimes', 'boolean'],
            'leafdepth'  => ['sometimes', 'integer', 'min:1', 'max:30'],
            'expandAll'  => ['sometimes', 'boolean'],
            'unlocked'   => ['sometimes', 'boolean'],
        ]);

        try {
            $result = $this->planner->plan($data);
        } catch (ProcessTimedOutException) {
            return response()->json([
                'message' => 'Pencarian melewati batas waktu. Turunkan Leaf depth atau kurangi skill.',
            ], 504);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }

        // Solver melaporkan penolakan yang sah (persona bukan hasil fusi, nama
        // salah ketik) lewat field `error`, bukan lewat exception. Itu masukan
        // yang tidak valid, bukan kerusakan server — 422, dan sarannya diteruskan.
        if (isset($result['error'])) {
            return response()->json([
                'message'     => $result['error'],
                'suggestions' => $result['suggestions'] ?? [],
            ], 422);
        }

        return response()->json($result);
    }

    /** Bahasa bebas → AI memilih build → solver menghitung rencananya. */
    public function ask(Request $request): JsonResponse
    {
        $data = $request->validate([
            'prompt'    => ['required', 'string', 'min:3', 'max:500'],
            'mc'        => ['nullable', 'integer', 'min:1', 'max:99'],
            'unlocked'  => ['sometimes', 'boolean'],
            'fast'      => ['sometimes', 'boolean'],
            'leafdepth' => ['sometimes', 'integer', 'min:1', 'max:30'],
            'expandAll' => ['sometimes', 'boolean'],
        ]);
        $unlocked = (bool) ($data['unlocked'] ?? false);

        // ai + solver bisa melewati max_execution_time bawaan php
        set_time_limit(config('fusion.ai_timeout') + config('fusion.timeout') + 10);

        try {
            $build = $this->planner->interpret($data['prompt'], $data['mc'] ?? null, $unlocked);
        } catch (ProcessTimedOutException) {
            return response()->json(['message' => 'AI terlalu lama menjawab. Coba lagi sebentar.'], 504);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }

        if (isset($build['error'])) {
            return response()->json(['message' => $build['error']], 422);
        }

        // mc dari form menang; lalu dari teks; terakhir 99
        $build['mc'] = $data['mc'] ?? $build['mc'] ?? 99;
        $request->merge([
            'persona'  => $build['persona'],
            'mc'       => $build['mc'],
            'skills'   => $build['skills'],
            'unlocked' => $unlocked || ($build['reward'] ?? false),
        ]);
        $response = $this->plan($request);
        $payload = $response->getData(true);

        // persona stat terbaik belum tentu sanggup membawa semua skill (slot warisan terbatas).
        // coba kandidat berikutnya menurut urutan stat, pilihan asli AI paling akhir.
        $failed = [];
        $candidates = collect($build['options'] ?? [])
            ->reject(fn ($c) => $c['persona'] === $build['persona'])
            ->take(4)->values();
        if (($build['ai_pick'] ?? null) && $build['ai_pick'] !== $build['persona']
            && ! $candidates->contains('persona', $build['ai_pick'])) {
            $candidates->push(['persona' => $build['ai_pick'], 'reward' => false]);
        }
        // server gratis cpu-nya kecil: berhenti mencoba setelah ~35 detik
        $deadline = microtime(true) + 35;
        foreach ($candidates as $c) {
            if ($payload['verified'] ?? false) {
                break;
            }
            // waktu habis: lompat langsung ke pilihan asli AI
            if (microtime(true) > $deadline && $c['persona'] !== ($build['ai_pick'] ?? null)) {
                continue;
            }
            $failed[] = $build['persona'];
            $request->merge(['persona' => $c['persona'], 'unlocked' => $unlocked || $c['reward']]);
            $alt = $this->plan($request);
            if ($alt->getStatusCode() !== 200) {
                continue;
            }
            [$response, $payload] = [$alt, $alt->getData(true)];
            $build['persona'] = $c['persona'];
            $build['reward'] = $c['reward'];
        }
        if ($failed) {
            $build['reason'] .= ' Dicoba urut stat: '.implode(', ', $failed).' belum bisa membawa semua skill'
                .(($payload['verified'] ?? false) ? ', jadi dipakai '.$build['persona'].'.' : '.');
        }
        // build ikut dikirim walau solver menolak, supaya form tetap bisa diisi
        $payload['ai'] = $build;

        return response()->json($payload, $response->getStatusCode());
    }
}
