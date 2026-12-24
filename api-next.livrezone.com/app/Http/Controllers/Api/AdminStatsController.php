<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AdminStatsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminStatsController extends Controller
{
    /**
     * Retourne les statistiques consolidées (base métier + Umami) sur N jours
     * glissants depuis minuit (1, 7, 14 ou 30 jours).
     */
    public function index(Request $request, AdminStatsService $statsService): JsonResponse
    {
        $validated = $request->validate([
            'days' => ['nullable', 'integer', Rule::in(AdminStatsService::ALLOWED_DAYS)],
        ]);

        $days = (int) ($validated['days'] ?? 7);

        return response()->json($statsService->getStats($days));
    }
}
