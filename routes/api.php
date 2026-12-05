<?php

use App\Http\Controllers\Api\FusionApiController;
use Illuminate\Support\Facades\Route;

// Dipakai oleh SPA Angular di frontend/. Stateless — tanpa sesi, tanpa CSRF.
Route::prefix('v1')->group(function () {
    Route::get('meta', [FusionApiController::class, 'meta']);
    Route::post('plan', [FusionApiController::class, 'plan']);
    Route::post('ask', [FusionApiController::class, 'ask'])->middleware('throttle:10,1');
});
