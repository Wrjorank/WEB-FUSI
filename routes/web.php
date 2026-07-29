<?php

use App\Http\Controllers\FusionController;
use Illuminate\Support\Facades\Route;

// SPA Angular disajikan sebagai berkas statis dari public/app oleh web server,
// jadi Laravel cuma perlu mengantar orang ke sana.
Route::redirect('/', '/app/');

// Halaman Blade lama tetap ada sebagai pembanding saat menelusuri masalah.
Route::get('/legacy', [FusionController::class, 'index']);
Route::get('/api/form-data', [FusionController::class, 'getFormData']);
Route::post('/api/predict', [FusionController::class, 'predict']);
