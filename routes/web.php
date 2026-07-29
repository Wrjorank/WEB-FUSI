<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\FusionController;

Route::get('/', [FusionController::class, 'index']);
Route::get('/api/form-data', [FusionController::class, 'getFormData']);
Route::post('/api/predict', [FusionController::class, 'predict']);
