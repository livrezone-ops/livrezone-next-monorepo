<?php

namespace App\Services;

use App\Models\Listing;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

class WhatsAppBotService
{
    private const REFERENCE_REGEX = '/\br-(\d+)\b/i';

    private const MAX_REPLIES_PER_MINUTE = 10;

    private const DEDUP_TTL_HOURS = 24;

    private const READ_DELAY_MIN_MS = 1000;

    private const READ_DELAY_MAX_MS = 1600;

    private const TYPING_DELAY_MIN_MS = 1500;

    private const TYPING_DELAY_MAX_MS = 3500;

    private const INTER_MESSAGE_GAP_MIN_MS = 350;

    private const INTER_MESSAGE_GAP_MAX_MS = 800;

    public function __construct(
        protected WhatsAppNotificationService $whatsapp
    ) {}

    /**
     * Traite un événement webhook entrant émis par Evolution API.
     *
     * @param  array<string, mixed>  $payload
     * @return array{status: string, reason?: string, listing_id?: int|null}
     */
    public function handleIncomingWebhook(array $payload): array
    {
        if (! config('services.whatsapp.bot_enabled', true) || ! config('services.whatsapp.enabled', false)) {
            return ['status' => 'ignored', 'reason' => 'bot_disabled'];
        }

        $event = strtolower((string) ($payload['event'] ?? ''));
        if (! in_array($event, ['messages.upsert', 'messages_upsert'], true)) {
            return ['status' => 'ignored', 'reason' => 'unsupported_event'];
        }

        $messageData = $this->normalizeMessageData($payload['data'] ?? null);
        if ($messageData === null) {
            return ['status' => 'ignored', 'reason' => 'empty_data'];
        }

        $key = is_array($messageData['key'] ?? null) ? $messageData['key'] : [];
        if (($key['fromMe'] ?? false) === true) {
            return ['status' => 'ignored', 'reason' => 'from_me'];
        }

        $remoteJid = (string) ($key['remoteJid'] ?? '');
        if ($this->shouldIgnoreJid($remoteJid)) {
            return ['status' => 'ignored', 'reason' => 'ignored_jid'];
        }

        if (! $this->hasUserMessageContent($messageData)) {
            return ['status' => 'ignored', 'reason' => 'non_user_message'];
        }

        $recipient = $this->resolveReplyTarget($key);
        if ($recipient === null) {
            return ['status' => 'ignored', 'reason' => 'missing_recipient'];
        }

        $listingId = $this->extractListingReference($messageData);
        if ($listingId === null) {
            return ['status' => 'ignored', 'reason' => 'no_reference', 'listing_id' => null];
        }

        $messageId = trim((string) ($key['id'] ?? ''));
        if ($messageId !== '' && ! Cache::add($this->dedupCacheKey($messageId), true, now()->addHours(self::DEDUP_TTL_HOURS))) {
            return ['status' => 'ignored', 'reason' => 'duplicate'];
        }

        $reply = $this->resolveListingResponse($listingId);
        if ($reply['message'] === null) {
            Log::info('WhatsApp Bot: référence introuvable, aucune réponse envoyée.', [
                'listing_id' => $listingId,
                'outcome' => $reply['outcome'],
                'recipient' => $this->maskRecipient($recipient),
            ]);

            return [
                'status' => 'ignored',
                'reason' => $reply['outcome'],
                'listing_id' => $listingId,
            ];
        }

        $rateLimitKey = 'whatsapp_bot:reply:'.sha1($recipient);
        if (RateLimiter::tooManyAttempts($rateLimitKey, self::MAX_REPLIES_PER_MINUTE)) {
            Log::warning('WhatsApp Bot: limite de débit atteinte pour un expéditeur.', [
                'recipient' => $this->maskRecipient($recipient),
            ]);

            return ['status' => 'ignored', 'reason' => 'rate_limited'];
        }
        RateLimiter::hit($rateLimitKey, 60);

        $this->dispatchSerializedReply($recipient, $reply['message'], [
            'listing_id' => $listingId,
            'outcome' => $reply['outcome'],
        ]);

        return [
            'status' => 'queued',
            'reason' => $reply['outcome'],
            'listing_id' => $listingId,
        ];
    }

    /**
     * Planifie l'envoi après la réponse HTTP du webhook pour éviter tout timeout,
     * puis sérialise les envois avec un verrou exclusif et des délais humains.
     *
     * @param  array<string, mixed>  $logContext
     */
    protected function dispatchSerializedReply(string $recipient, string $message, array $logContext): void
    {
        $humanize = (bool) config('services.whatsapp.humanize_delay', true);
        $whatsapp = $this->whatsapp;
        $maskedRecipient = $this->maskRecipient($recipient);

        $sendCallback = function () use ($recipient, $message, $humanize, $whatsapp, $maskedRecipient, $logContext): void {
            try {
                Cache::lock('whatsapp_bot:send_serial', 60)->block(45, function () use ($recipient, $message, $humanize, $whatsapp, $maskedRecipient, $logContext): void {
                    $typingDelayMs = null;

                    if ($humanize) {
                        // Pause de lecture >= 1s avant que l'indicateur « en train d'écrire » n'apparaisse
                        usleep(random_int(self::READ_DELAY_MIN_MS, self::READ_DELAY_MAX_MS) * 1000);
                        $typingDelayMs = random_int(self::TYPING_DELAY_MIN_MS, self::TYPING_DELAY_MAX_MS);
                    }

                    $sent = $whatsapp->sendReply($recipient, $message, $typingDelayMs);

                    Log::info('WhatsApp Bot: réponse traitée.', array_merge($logContext, [
                        'recipient' => $maskedRecipient,
                        'typing_delay_ms' => $typingDelayMs,
                        'sent' => $sent,
                    ]));

                    if ($humanize) {
                        usleep(random_int(self::INTER_MESSAGE_GAP_MIN_MS, self::INTER_MESSAGE_GAP_MAX_MS) * 1000);
                    }
                });
            } catch (LockTimeoutException $e) {
                Log::warning('WhatsApp Bot: délai d\'attente du verrou séquentiel dépassé.', array_merge($logContext, [
                    'recipient' => $maskedRecipient,
                    'error' => $e->getMessage(),
                ]));
            }
        };

        if (app()->runningUnitTests()) {
            $sendCallback();

            return;
        }

        dispatch($sendCallback)->afterResponse();
    }

    /**
     * Extrait l'identifiant d'annonce depuis les champs texte du message ou
     * l'aperçu Facebook (`contextInfo.externalAdReply`), insensible à la casse.
     *
     * @param  array<string, mixed>  $data
     */
    public function extractListingReference(array $data): ?int
    {
        foreach ($this->extractCandidateTexts($data) as $text) {
            if (preg_match(self::REFERENCE_REGEX, $text, $matches)) {
                $id = (int) $matches[1];
                if ($id > 0) {
                    return $id;
                }
            }
        }

        return null;
    }

    /**
     * Recherche l'annonce en base et construit la réponse adaptée à son état.
     *
     * @return array{outcome: string, message: ?string}
     */
    public function resolveListingResponse(int $listingId): array
    {
        $listing = Listing::query()
            ->with(['user.profile.city'])
            ->find($listingId);

        if (! $listing) {
            return [
                'outcome' => 'not_found',
                'message' => null,
            ];
        }

        if ($listing->deleted_at !== null) {
            return [
                'outcome' => 'deleted',
                'message' => $this->inactiveListingMessage(),
            ];
        }

        if ($listing->status === 'sold' || ($listing->status === 'published' && (int) $listing->quantity <= 0)) {
            return [
                'outcome' => 'sold_or_unavailable',
                'message' => $this->formatUnavailableWithSimilar($listing),
            ];
        }

        if ($listing->status !== 'published') {
            return [
                'outcome' => 'inactive',
                'message' => $this->inactiveListingMessage(),
            ];
        }

        return [
            'outcome' => 'found',
            'message' => $this->formatAvailableListingMessage($listing),
        ];
    }

    /**
     * Construit l'URL publique canonique côté frontend (alignée sur lib/book-slug.ts).
     */
    public function buildCanonicalUrl(Listing $listing): string
    {
        $frontendUrl = rtrim((string) config('app.frontend_url'), '/');
        $nickname = $listing->user?->profile?->nickname ?: 'utilisateur-'.$listing->user_id;
        $isbn = trim((string) ($listing->isbn_13 ?? ''));
        $isbnPart = $isbn !== '' ? $isbn : 'livre';

        $rawSlug = Str::slug((string) $listing->title);
        $titleSlug = substr($rawSlug, 0, 60);

        $listingSlug = "{$listing->id}-{$isbnPart}".($titleSlug !== '' ? "-{$titleSlug}" : '');

        return "{$frontendUrl}/{$nickname}/{$listingSlug}";
    }

    /**
     * Retourne le prix effectif affiché pour l'annonce (gestion promo & pack).
     */
    public function resolveEffectivePrice(Listing $listing): int
    {
        if ($listing->listing_type === 'pack') {
            $base = (int) ($listing->pack_price ?? $listing->price ?? 0);
            $discount = $listing->pack_discount_price;

            if ($discount !== null && (int) $discount >= 0 && (int) $discount < $base) {
                return (int) $discount;
            }

            return $base;
        }

        $base = (int) ($listing->price ?? 0);
        $discount = $listing->discount_price;

        if ($discount !== null && (int) $discount >= 0 && (int) $discount < $base) {
            return (int) $discount;
        }

        return $base;
    }

    protected function formatAvailableListingMessage(Listing $listing): string
    {
        $price = number_format($this->resolveEffectivePrice($listing), 0, ',', ' ');
        $currency = trim((string) ($listing->currency ?: 'MAD'));
        $seller = $listing->user?->profile?->nickname ?: ($listing->user?->name ?: 'Librairie LivreZone');
        $city = trim((string) ($listing->user?->profile?->city?->name ?? ''));
        $phone = trim((string) ($listing->user?->profile?->phone ?? ''));
        $url = $this->buildCanonicalUrl($listing);

        $greeting = $this->pickVariant([
            'Bonjour ! 👋',
            'Bonjour 👋',
            'Salam ! 👋',
            'Salut ! 👋',
            'Bonjour, merci pour votre message 👋',
            'Bienvenue sur LivreZone ! 👋',
        ]);

        $intro = $this->pickVariant([
            'Voici l\'annonce que vous recherchez sur LivreZone :',
            'Voici les détails de cette annonce sur LivreZone :',
            'Voici la fiche du livre correspondant à votre demande :',
            'Vous trouverez l\'annonce demandée juste ici :',
            'Voici toutes les informations concernant ce livre :',
            'Retrouvez cette annonce directement sur LivreZone :',
        ]);

        $linkLabel = $this->pickVariant([
            '🔗 Consultez l\'annonce :',
            '🔗 Voir l\'annonce complète :',
            '🔗 Lien direct vers l\'annonce :',
            '🔗 Accéder à l\'annonce :',
        ]);

        $closing = $this->pickVariant([
            'Bonne visite sur LivreZone !',
            'Bonne lecture !',
            'À bientôt sur LivreZone !',
            'Belle découverte sur LivreZone !',
            'N\'hésitez pas si vous recherchez d\'autres livres.',
            'Bonne continuation sur LivreZone !',
        ]);

        $lines = [
            $greeting,
            '',
            $intro,
            '',
            "📚 {$listing->title}",
            "💰 Prix : {$price} {$currency}",
            "🏪 Vendeur : {$seller}",
        ];

        if ($city !== '') {
            $lines[] = "📍 Ville : {$city}";
        }

        if ($phone !== '') {
            $lines[] = "📞 Téléphone : {$phone}";
        }

        $lines[] = '';
        $lines[] = $linkLabel;
        $lines[] = $url;
        $lines[] = '';
        $lines[] = $closing;

        return implode("\n", $lines);
    }

    protected function formatUnavailableWithSimilar(Listing $listing): string
    {
        $intro = $this->pickVariant([
            "Cette annonce ({$listing->title}) a déjà été vendue ou n'est plus en stock sur LivreZone.",
            "Le livre « {$listing->title} » vient d'être vendu ou n'est malheureusement plus disponible en stock.",
            "Oups ! L'annonce « {$listing->title} » n'est plus disponible (vendue ou stock épuisé).",
        ]);

        $lines = [$intro];

        $similar = $this->findSimilarListings($listing);
        if ($similar->isNotEmpty()) {
            $lines[] = '';
            $lines[] = $this->pickVariant([
                '📚 Voici d\'autres annonces similaires actuellement disponibles :',
                '📚 Ces annonces similaires sont toujours disponibles sur LivreZone :',
                '📚 Vous pourriez être intéressé(e) par ces exemplaires disponibles :',
            ]);
            foreach ($similar as $item) {
                $price = number_format($this->resolveEffectivePrice($item), 0, ',', ' ');
                $currency = trim((string) ($item->currency ?: 'MAD'));
                $lines[] = "• {$item->title} — {$price} {$currency}";
                $lines[] = '  '.$this->buildCanonicalUrl($item);
            }
        }

        return implode("\n", $lines);
    }

    /**
     * @return Collection<int, Listing>
     */
    protected function findSimilarListings(Listing $listing, int $limit = 3): Collection
    {
        $baseQuery = fn () => Listing::query()
            ->with(['user.profile'])
            ->where('status', 'published')
            ->whereNull('deleted_at')
            ->where('quantity', '>', 0)
            ->where('id', '!=', $listing->id);

        if ($listing->book_id || $listing->isbn_13) {
            $byBook = $baseQuery()
                ->where(function ($q) use ($listing) {
                    if ($listing->book_id) {
                        $q->where('book_id', $listing->book_id);
                    }
                    if ($listing->isbn_13) {
                        $q->orWhere('isbn_13', $listing->isbn_13);
                    }
                })
                ->latest('published_at')
                ->limit($limit)
                ->get();

            if ($byBook->isNotEmpty()) {
                return $byBook;
            }
        }

        if ($listing->category_id) {
            return $baseQuery()
                ->where('category_id', $listing->category_id)
                ->latest('published_at')
                ->limit($limit)
                ->get();
        }

        return collect();
    }

    protected function inactiveListingMessage(): string
    {
        return $this->pickVariant([
            "Cette annonce n'est malheureusement plus disponible sur LivreZone.",
            "Désolé, cette annonce a été retirée ou n'est plus active sur LivreZone.",
            "Cette offre n'est plus en ligne sur LivreZone actuellement.",
        ]);
    }

    /**
     * @param  array<int, string>  $variants
     */
    protected function pickVariant(array $variants): string
    {
        return $variants[random_int(0, count($variants) - 1)];
    }

    protected function normalizeMessageData(mixed $rawData): ?array
    {
        if (! is_array($rawData)) {
            return null;
        }

        if (isset($rawData['key'])) {
            return $rawData;
        }

        if (isset($rawData[0]) && is_array($rawData[0])) {
            return $rawData[0];
        }

        return null;
    }

    protected function shouldIgnoreJid(string $remoteJid): bool
    {
        if ($remoteJid === '' || $remoteJid === 'status@broadcast') {
            return true;
        }

        return str_ends_with($remoteJid, '@g.us') || str_ends_with($remoteJid, '@newsletter');
    }

    /**
     * @param  array<string, mixed>  $key
     */
    protected function resolveReplyTarget(array $key): ?string
    {
        $remoteJidAlt = trim((string) ($key['remoteJidAlt'] ?? ''));
        if ($remoteJidAlt !== '' && str_ends_with($remoteJidAlt, '@s.whatsapp.net')) {
            return $remoteJidAlt;
        }

        $remoteJid = trim((string) ($key['remoteJid'] ?? ''));

        return $remoteJid !== '' ? $remoteJid : null;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    protected function hasUserMessageContent(array $data): bool
    {
        return count($this->extractCandidateTexts($data)) > 0;
    }

    /**
     * Retourne toutes les chaînes pertinentes d'un message Baileys / Evolution API
     * (texte direct en premier, puis aperçu Facebook `externalAdReply`).
     *
     * @param  array<string, mixed>  $data
     * @return array<int, string>
     */
    protected function extractCandidateTexts(array $data): array
    {
        $message = is_array($data['message'] ?? null) ? $data['message'] : [];
        if (isset($message['ephemeralMessage']['message']) && is_array($message['ephemeralMessage']['message'])) {
            $message = $message['ephemeralMessage']['message'];
        }

        $rootAdReply = $data['contextInfo']['externalAdReply'] ?? [];
        $extAdReply = $message['extendedTextMessage']['contextInfo']['externalAdReply'] ?? [];

        $candidates = [
            $message['conversation'] ?? null,
            $message['extendedTextMessage']['text'] ?? null,
            $message['imageMessage']['caption'] ?? null,
            $message['videoMessage']['caption'] ?? null,
            $rootAdReply['body'] ?? null,
            $rootAdReply['title'] ?? null,
            $extAdReply['body'] ?? null,
            $extAdReply['title'] ?? null,
            $rootAdReply['sourceUrl'] ?? null,
            $extAdReply['sourceUrl'] ?? null,
        ];

        $texts = [];
        foreach ($candidates as $candidate) {
            if (is_string($candidate) && trim($candidate) !== '') {
                $texts[] = trim($candidate);
            }
        }

        return $texts;
    }

    protected function dedupCacheKey(string $messageId): string
    {
        return 'whatsapp_bot:msg:'.sha1($messageId);
    }

    protected function maskRecipient(string $recipient): string
    {
        $clean = explode('@', $recipient, 2)[0];
        if (strlen($clean) <= 4) {
            return '****';
        }

        return substr($clean, 0, 3).'****'.substr($clean, -2);
    }
}
