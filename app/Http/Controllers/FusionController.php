<?php

namespace App\Http\Controllers;

use App\Services\FusionPlanner;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * Halaman Blade lama. Dipertahankan sebagai pembanding saat menelusuri masalah;
 * UI utama sekarang SPA Angular di /app.
 *
 * Semua kerja nyata ada di FusionPlanner — dulu controller ini memegang
 * salinannya sendiri, dan salinan itulah yang menyimpan bug jalur Python
 * hardcode ke venv Windows.
 */
class FusionController extends Controller
{
    public function __construct(private readonly FusionPlanner $planner) {}

    public function index()
    {
        return view('welcome');
    }

    public function getFormData()
    {
        try {
            $catalog = $this->planner->catalog();
        } catch (RuntimeException $e) {
            return response()->json(['error' => $e->getMessage()], 404);
        }

        return response()->json([
            'personas' => $catalog['personas'],
            // Halaman lama mengharapkan daftar nama datar, bukan objek.
            'skills'   => array_column($catalog['skills'], 'name'),
        ]);
    }

    public function predict(Request $request)
    {
        $validated = $request->validate([
            'persona'   => 'required|string',
            'mc'        => 'required|integer|min:1|max:99',
            'skills'    => 'required|array',
            'skills.*'  => 'string',
            'leafdepth' => 'sometimes|integer|min:1|max:30',
        ]);

        try {
            return response()->json($this->planner->plan([
                ...$validated,
                'fast'      => $request->boolean('fast', config('fusion.fast_default')),
                'expandAll' => $request->boolean('expand_all'),
                'unlocked'  => $request->boolean('unlocked'),
            ]));
        } catch (RuntimeException $e) {
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }
}
