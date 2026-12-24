<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class WhatsAppNotificationService
{
    /**
     * Envoie un message texte WhatsApp via la passerelle Evolution API.
     * Usage strictement transactionnel (protection du numéro contre le ban Meta).
     */
    public function sendText(string $phone, string $message): bool
    {
        $number = $this->normalizePhone($phone);
        if (! $number) {
            Log::warning('WhatsApp Notification: numéro invalide ou manquant.');

            return false;
        }

        return $this->dispatchText($number, $message);
    }

    /**
     * Répond à un visiteur entrant sans forcer l'indicatif marocain (+212) :
     * accepte un numéro international ou un JID WhatsApp (@s.whatsapp.net / @lid).
     */
    public function sendReply(string $recipient, string $message, ?int $delayMs = null): bool
    {
        $target = $this->resolveReplyRecipient($recipient);
        if (! $target) {
            Log::warning('WhatsApp Bot: destinataire invalide ou manquant.');

            return false;
        }

        return $this->dispatchText($target, $message, $delayMs);
    }

    protected function dispatchText(string $number, string $message, ?int $delayMs = null): bool
    {
        if (! config('services.whatsapp.enabled', false)) {
            return false;
        }

        $apiUrl = rtrim((string) config('services.whatsapp.api_url'), '/');
        $apiKey = config('services.whatsapp.api_key');
        $instance = config('services.whatsapp.instance', 'livrezone');

        if (! $apiUrl || ! $apiKey || ! $instance) {
            Log::warning('WhatsApp Notification: configuration manquante (url / apikey / instance).');

            return false;
        }

        $payload = [
            'number' => $number,
            'text' => $message,
        ];

        if ($delayMs !== null && $delayMs > 0) {
            $payload['delay'] = $delayMs;
        }

        $timeoutSeconds = ($delayMs !== null && $delayMs > 0)
            ? max(15, (int) ceil($delayMs / 1000) + 10)
            : 10;

        try {
            $response = Http::withHeaders(['apikey' => $apiKey])
                ->timeout($timeoutSeconds)
                ->post("{$apiUrl}/message/sendText/{$instance}", $payload);

            if ($response->failed()) {
                Log::error('WhatsApp Notification failed: '.$response->body());

                return false;
            }

            return true;
        } catch (\Exception $e) {
            Log::error('WhatsApp Notification Exception: '.$e->getMessage());

            return false;
        }
    }

    protected function resolveReplyRecipient(string $recipient): ?string
    {
        $trimmed = trim($recipient);
        if ($trimmed === '') {
            return null;
        }

        if (str_ends_with($trimmed, '@s.whatsapp.net')) {
            $digits = preg_replace('/[^0-9]/', '', explode('@', $trimmed, 2)[0]);

            return $digits !== '' ? $digits : null;
        }

        if (str_ends_with($trimmed, '@lid')) {
            return $trimmed;
        }

        $digits = preg_replace('/[^0-9]/', '', $trimmed);

        return $digits !== '' ? $digits : null;
    }

    /**
     * Normalise un numéro marocain vers le format international attendu par
     * Evolution API (ex : "0675245752" => "212675245752", gère "+212…"/"212…").
     */
    public function normalizePhone(?string $phone): ?string
    {
        $digits = preg_replace('/[^0-9]/', '', (string) $phone);

        if ($digits === '' || $digits === null) {
            return null;
        }

        if (str_starts_with($digits, '212')) {
            return $digits;
        }

        if (str_starts_with($digits, '0')) {
            return '212'.substr($digits, 1);
        }

        // Numéro opérateur sans 0 ni indicatif (ex : 6XXXXXXXX)
        return '212'.$digits;
    }
}
