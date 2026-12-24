<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\WhatsAppBotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WhatsAppWebhookController extends Controller
{
    /**
     * Réception des événements Evolution API (webhook public sécurisé par secret).
     */
    public function handle(Request $request, WhatsAppBotService $bot): JsonResponse
    {
        $secret = (string) config('services.whatsapp.webhook_secret');
        $header = (string) $request->header('X-Webhook-Secret');

        if ($secret === '' || ! hash_equals($secret, $header)) {
            return response()->json(['error' => 'Unauthorized'], 403);
        }

        $result = $bot->handleIncomingWebhook($request->json()->all());

        return response()->json([
            'ok' => true,
            'result' => $result,
        ]);
    }
}
