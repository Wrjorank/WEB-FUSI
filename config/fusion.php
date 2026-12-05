<?php

return [

    /*
    | Interpreter yang dipakai menjalankan pyton-ai/src/predict.py.
    |
    | Di Windows/Laragon ini biasanya venv lokal; di container Linux cukup
    | `python3` bawaan sistem, karena jalur default solver hanya memakai
    | pustaka standar (json/os/re) — tanpa sklearn, pandas, atau numpy.
    */
    'python' => env('PYTHON_BIN', PHP_OS_FAMILY === 'Windows'
        ? base_path('.venv/Scripts/python.exe')
        : 'python3'),

    /*
    | Layer Random Forest hanya mengurutkan kandidat; mematikannya memberi
    | rencana yang identik dan jauh lebih cepat. Di deployment gratis, model
    | 62 MB itu sengaja tidak diikutkan, jadi defaultnya mati.
    */
    'fast_default' => env('FUSION_FAST_DEFAULT', true),

    'timeout' => (int) env('FUSION_TIMEOUT', 180),

    // AI bisa mencoba beberapa model + revisi; dibatasi terpisah dari solver
    'ai_timeout' => (int) env('FUSION_AI_TIMEOUT', 150),

    // lewat config, bukan getenv(): setelah `config:cache` env() tidak terbaca lagi
    'gemini' => [
        'key'   => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-2.5-flash'),
    ],

];
