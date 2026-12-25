<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ReferenceDataService;

class ReferenceDataController extends Controller
{
    public function index()
    {
        // « private » (et non « public ») : avec Origin: https://livrezone.com,
        // Sanctum statefulApi() pose Set-Cookie (session/XSRF) sur la réponse.
        return response()
            ->json(app(ReferenceDataService::class)->getAll())
            ->header('Cache-Control', 'private, max-age=3600');
    }
}
