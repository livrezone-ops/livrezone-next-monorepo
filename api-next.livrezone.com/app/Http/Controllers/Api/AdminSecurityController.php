<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AdminSecurityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

class AdminSecurityController extends Controller
{
    /**
     * Retourne les statistiques de sécurité Cloudflare (plan Free) sur N jours.
     */
    public function index(Request $request, AdminSecurityService $securityService): JsonResponse
    {
        $days = $this->validatedDays($request);

        return response()->json($securityService->getSecurityStats($days));
    }

    /**
     * Exporte en fichier JSON téléchargeable les statistiques et attaques bloquées.
     */
    public function export(Request $request, AdminSecurityService $securityService): Response
    {
        $days = $this->validatedDays($request);
        $payload = $securityService->getSecurityStats($days);
        $filename = sprintf(
            'cloudflare-security-%dd-%s.json',
            $days,
            now(AdminSecurityService::TIMEZONE)->format('Y-m-d_His')
        );

        return response(
            json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n",
            200,
            [
                'Content-Type' => 'application/json; charset=utf-8',
                'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            ]
        );
    }

    private function validatedDays(Request $request): int
    {
        $validated = $request->validate([
            'days' => ['nullable', 'integer', Rule::in(AdminSecurityService::ALLOWED_DAYS)],
        ]);

        return (int) ($validated['days'] ?? 1);
    }
}
