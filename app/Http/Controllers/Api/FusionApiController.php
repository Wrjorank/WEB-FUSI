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
}
