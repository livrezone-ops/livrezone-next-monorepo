<?php

namespace App\Services;

use App\Models\Listing;
use App\Models\Profile;
use App\Models\Setting;
use App\Models\User;
use App\Support\NotificationChannels;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Source de vérité unique pour la gestion des abonnements :
 * éligibilité aux notifications, visibilité des demandes, limites de publications,
 * prix, expiration et changement de profil (upgrade/downgrade).
 *
 * Toute la logique auparavant en dur (PROMO_PRO_FREE, MAX_FREE_LISTINGS,
 * PRO_NOTIFICATION_DELAY_HOURS, etc.) est centralisée ici.
 */
class SubscriptionService
{
    public const TYPES = ['free', 'pro', 'premium'];

    public const PROMO_CACHE_KEY = 'livrezone.promo_pro_free';

    public const PROMO_SETTING_KEY = 'promo_pro_free';

    public const PROMO_UNTIL_CACHE_KEY = 'livrezone.promo_pro_free_until';

    public const PROMO_UNTIL_SETTING_KEY = 'promo_pro_free_until';

    /** Réglages modifiables depuis l'admin : clé de réglage => clé .env de repli. */
    public const EDITABLE_SETTINGS = [
        'max_free_listings' => 'MAX_FREE_LISTINGS',
        'pro_price' => 'PRO_PRICE',
        'premium_price' => 'PREMIUM_PRICE',
        'pro_price_semiannual' => 'PRO_PRICE_SEMIANNUAL',
        'premium_price_semiannual' => 'PREMIUM_PRICE_SEMIANNUAL',
        'pro_price_yearly' => 'PRO_PRICE_YEARLY',
        'premium_price_yearly' => 'PREMIUM_PRICE_YEARLY',
        'notification_delay_hours' => 'PRO_NOTIFICATION_DELAY_HOURS',
        'subscription_grace_period_days' => 'SUBSCRIPTION_GRACE_PERIOD_DAYS',
        'subscriptions_disabled' => 'SUBSCRIPTIONS_DISABLED',
        'method_virement' => 'PAYMENT_METHOD_VIREMENT',
        'method_especes' => 'PAYMENT_METHOD_ESPECES',
        'method_cheque' => 'PAYMENT_METHOD_CHEQUE',
        'method_autre' => 'PAYMENT_METHOD_AUTRE',
        'gateway_cmi' => 'CMI_ENABLED',
        'gateway_fatourati' => 'FATOURATI_ENABLED',
        'telegram_pro_enabled' => 'TELEGRAM_PRO_ENABLED',
        'chat_digest_hours' => 'CHAT_DIGEST_HOURS',
    ];

    /**
     * Inscriptions Pro/Premium bloquées momentanément par l'admin ?
     */
    public function areSubscriptionsDisabled(): bool
    {
        return (bool) $this->setting('subscriptions_disabled', 'SUBSCRIPTIONS_DISABLED', false);
    }

    /**
     * Moyens de paiement manuels activés par l'admin
     * (les passerelles en ligne sont gérées séparément via PaymentGatewayService).
     *
     * @return string[]
     */
    public function enabledPaymentMethods(): array
    {
        $methods = [
            'virement' => 'method_virement',
            'especes' => 'method_especes',
            'cheque' => 'method_cheque',
            'autre' => 'method_autre',
        ];

        return collect($methods)
            ->filter(fn ($settingKey) => (bool) $this->setting($settingKey, self::EDITABLE_SETTINGS[$settingKey], true))
            ->keys()
            ->values()
            ->all();
    }

    /**
     * Lit un réglage : valeur admin (DB, prioritaire) sinon variable d'environnement.
     * Mise en cache permanente, invalidée à chaque écriture.
     * Tolérante à l'absence de la table settings (installation fraîche non migrée).
     */
    public function setting(string $key, string $envKey, mixed $default): mixed
    {
        return Cache::rememberForever("livrezone.setting.{$key}", function () use ($key, $envKey, $default) {
            try {
                $setting = Setting::find($key);
            } catch (\Throwable) {
                return $default;
            }

            if ($setting !== null && $setting->value !== null && $setting->value !== '') {
                return $setting->value;
            }

            return env($envKey, $default);
        });
    }

    /**
     * Écrit un réglage admin (effet immédiat, persiste aux déploiements).
     */
    public function setSetting(string $key, mixed $value): void
    {
        if (! array_key_exists($key, self::EDITABLE_SETTINGS)) {
            throw new \InvalidArgumentException("Réglage non éditable : {$key}");
        }

        // Les booléens doivent être stockés explicitement ('1'/'0') :
        // (string) false donnerait '' et serait relu comme "absent".
        $storedValue = is_bool($value) ? ($value ? '1' : '0') : (string) $value;

        Setting::updateOrCreate(['key' => $key], ['value' => $storedValue]);
        Cache::forget("livrezone.setting.{$key}");
        // /reference-data (page tarification) embarque prix et délais : invalider.
        Cache::forget('reference_data');
    }

    /**
     * Valeurs courantes des réglages éditables (pour l'UI admin).
     */
    public function getEditableSettings(): array
    {
        return [
            'max_free_listings' => $this->getMaxFreeListings(),
            'pro_price' => $this->getProPrice(),
            'premium_price' => $this->getPremiumPrice(),
            'pro_price_semiannual' => $this->getProPriceSemiannual(),
            'premium_price_semiannual' => $this->getPremiumPriceSemiannual(),
            'pro_price_yearly' => $this->getProPriceYearly(),
            'premium_price_yearly' => $this->getPremiumPriceYearly(),
            'notification_delay_hours' => $this->getNotificationDelayHours(),
            'subscription_grace_period_days' => $this->getGracePeriodDays(),
            'subscriptions_disabled' => (int) $this->areSubscriptionsDisabled(),
            'telegram_pro_enabled' => (int) $this->isTelegramForProEnabled(),
            'chat_digest_hours' => $this->getChatDigestHours(),
            'method_virement' => (int) in_array('virement', $this->enabledPaymentMethods(), true),
            'method_especes' => (int) in_array('especes', $this->enabledPaymentMethods(), true),
            'method_cheque' => (int) in_array('cheque', $this->enabledPaymentMethods(), true),
            'method_autre' => (int) in_array('autre', $this->enabledPaymentMethods(), true),
            'gateway_cmi' => (int) app(PaymentGatewayService::class)->isEnabled('cmi'),
            'gateway_fatourati' => (int) app(PaymentGatewayService::class)->isEnabled('fatourati'),
        ];
    }

    /**
     * Prix semestriel (6 mois) Pro (par défaut 6× le mensuel si non défini).
     */
    public function getProPriceSemiannual(): float
    {
        return $this->semiannualPrice('pro_price_semiannual', 'PRO_PRICE_SEMIANNUAL', $this->getProPrice());
    }

    /**
     * Prix semestriel (6 mois) Premium (par défaut 6× le mensuel si non défini).
     */
    public function getPremiumPriceSemiannual(): float
    {
        return $this->semiannualPrice('premium_price_semiannual', 'PREMIUM_PRICE_SEMIANNUAL', $this->getPremiumPrice());
    }

    private function semiannualPrice(string $key, string $envKey, float $monthlyPrice): float
    {
        $value = (float) $this->setting($key, $envKey, 0);

        return $value > 0 ? $value : round($monthlyPrice * 6, 2);
    }

    /**
     * Prix annuel Pro (2 mois offerts par défaut = 10x le mensuel).
     */
    public function getProPriceYearly(): float
    {
        return $this->yearlyPrice('pro_price_yearly', 'PRO_PRICE_YEARLY', $this->getProPrice());
    }

    /**
     * Prix annuel Premium (2 mois offerts par défaut = 10x le mensuel).
     */
    public function getPremiumPriceYearly(): float
    {
        return $this->yearlyPrice('premium_price_yearly', 'PREMIUM_PRICE_YEARLY', $this->getPremiumPrice());
    }

    private function yearlyPrice(string $key, string $envKey, float $monthlyPrice): float
    {
        $value = (float) $this->setting($key, $envKey, 0);

        // 0 ou non défini : calculé depuis le mensuel (10 mois = 2 mois offerts).
        return $value > 0 ? $value : round($monthlyPrice * 10, 2);
    }

    /**
     * Promo « Pro offert pour les free » : pilotée depuis l'admin (persistée
     * en DB, mise en cache pour la perf), avec repli sur la variable
     * d'environnement si aucun réglage n'a jamais été enregistré.
     * Prend en compte la date d'expiration optionnelle `promo_pro_free_until`
     * (évaluée dynamiquement : coupure automatique à la fin du jour indiqué).
     */
    public function isPromoProFree(): bool
    {
        $enabled = Cache::rememberForever(self::PROMO_CACHE_KEY, function () {
            try {
                $setting = Setting::find(self::PROMO_SETTING_KEY);
            } catch (\Throwable) {
                $setting = null;
            }

            if ($setting !== null) {
                return filter_var($setting->value, FILTER_VALIDATE_BOOLEAN);
            }

            return filter_var(env('PROMO_PRO_FREE', false), FILTER_VALIDATE_BOOLEAN);
        });

        if (! $enabled) {
            return false;
        }

        $until = $this->getPromoProFreeUntil();
        if ($until !== null) {
            try {
                if (Carbon::parse($until)->endOfDay()->isPast()) {
                    return false;
                }
            } catch (\Throwable) {
                // Valeur mal formée : on ignore l'expiration plutôt que casser le site.
            }
        }

        return true;
    }

    /**
     * Date d'expiration (YYYY-MM-DD) de la promo Pro gratuit, ou null si sans limite.
     */
    public function getPromoProFreeUntil(): ?string
    {
        return Cache::rememberForever(self::PROMO_UNTIL_CACHE_KEY, function () {
            try {
                $setting = Setting::find(self::PROMO_UNTIL_SETTING_KEY);
            } catch (\Throwable) {
                return null;
            }

            if ($setting === null || trim((string) $setting->value) === '') {
                return null;
            }

            return trim((string) $setting->value);
        });
    }

    /**
     * Active/désactive la promo Pro gratuit (admin), avec date d'expiration
     * optionnelle (format YYYY-MM-DD, incluse jusqu'à 23:59:59).
     */
    public function setPromoProFree(bool $active, ?string $until = null, bool $updateUntil = false): void
    {
        Setting::updateOrCreate(
            ['key' => self::PROMO_SETTING_KEY],
            ['value' => $active ? '1' : '0']
        );

        if ($updateUntil) {
            $normalized = ($until !== null && trim($until) !== '')
                ? Carbon::parse($until)->toDateString()
                : '';

            Setting::updateOrCreate(
                ['key' => self::PROMO_UNTIL_SETTING_KEY],
                ['value' => $normalized]
            );
            Cache::forget(self::PROMO_UNTIL_CACHE_KEY);
        }

        Cache::forget(self::PROMO_CACHE_KEY);
        // La page tarification lit la promo via /reference-data (cache 24 h).
        Cache::forget('reference_data');
    }

    /**
     * Abonnement effectif en tenant compte des privilèges admin (assimilés à
     * premium) et de la promo (free traité comme pro).
     */
    public function getEffectiveSubscription(?Profile $profile, ?User $user = null): string
    {
        $resolvedUser = $user ?? $profile?->user;

        if ($resolvedUser?->is_admin) {
            return 'premium';
        }

        $base = $profile->subscription_type ?? 'free';

        if ($this->isPromoProFree() && $base === 'free') {
            return 'pro';
        }

        return $base;
    }

    public function canReceiveNotifications(?Profile $profile, ?User $user = null): bool
    {
        return $this->getEffectiveSubscription($profile, $user) !== 'free';
    }

    /**
     * Telegram ouvert aux comptes Pro par l'admin ?
     * (Premium l'a toujours — voir allowedNotificationChannels.)
     */
    public function isTelegramForProEnabled(): bool
    {
        return (bool) $this->setting('telegram_pro_enabled', 'TELEGRAM_PRO_ENABLED', false);
    }

    /**
     * Canaux de notification autorisés selon l'abonnement.
     * Free    : in-app (database) uniquement.
     * Pro     : in-app + Telegram si l'admin a activé `telegram_pro_enabled`.
     * Premium : in-app + email + telegram (toujours).
     */
    public function allowedNotificationChannels(?Profile $profile, ?User $user = null): array
    {
        $effective = $this->getEffectiveSubscription($profile, $user);

        if ($effective === 'premium') {
            return [NotificationChannels::MAIL, NotificationChannels::DATABASE, NotificationChannels::TELEGRAM];
        }

        if ($effective === 'pro' && $this->isTelegramForProEnabled()) {
            return [NotificationChannels::DATABASE, NotificationChannels::TELEGRAM];
        }

        return [NotificationChannels::DATABASE];
    }

    /**
     * Fenêtre du digest des messages de chat (heures) : une seule notification
     * récapitulative par fenêtre, configurable depuis l'admin (1 à 168 h).
     */
    public function getChatDigestHours(): int
    {
        return max(1, (int) $this->setting('chat_digest_hours', 'CHAT_DIGEST_HOURS', 6));
    }

    public function canViewDemandes(?Profile $profile, ?User $user = null): bool
    {
        return $this->getEffectiveSubscription($profile, $user) !== 'free';
    }

    public function getNotificationDelayHours(): int
    {
        return (int) $this->setting('notification_delay_hours', 'PRO_NOTIFICATION_DELAY_HOURS', 3);
    }

    /**
     * Seuil de visibilité des demandes pour le viewer.
     * Pro     : published_at <= now - délai.
     * Premium : null (aucun seuil).
     */
    public function getDemandesVisibilityThreshold(?Profile $profile, ?User $user = null): ?Carbon
    {
        if ($this->getEffectiveSubscription($profile, $user) === 'pro') {
            return now()->subHours($this->getNotificationDelayHours());
        }

        return null;
    }

    public function getMaxFreeListings(): int
    {
        return (int) $this->setting('max_free_listings', 'MAX_FREE_LISTINGS', 25);
    }

    /** Nombre maximum d'images par annonce (principale incluse) selon l'offre. */
    public const MAX_LISTING_IMAGES = [
        'free' => 2,
        'pro' => 5,
        'premium' => 10,
    ];

    /**
     * Nombre maximum d'images par annonce (couverture principale incluse).
     * Free : 2, Pro : 5, Premium : 10 (admin assimilé à premium).
     */
    public function getMaxListingImages(?Profile $profile, ?User $user = null): int
    {
        $effective = $this->getEffectiveSubscription($profile, $user);

        return self::MAX_LISTING_IMAGES[$effective] ?? self::MAX_LISTING_IMAGES['free'];
    }

    /**
     * Nombre maximum d'annonces actives. 0 = illimité.
     * Free est limité par MAX_FREE_LISTINGS (0 = illimité).
     * Pro / Premium = illimité.
     */
    public function getMaxListings(?Profile $profile, ?User $user = null): int
    {
        if ($this->getEffectiveSubscription($profile, $user) === 'free') {
            return $this->getMaxFreeListings();
        }

        return 0;
    }

    public function hasReachedListingLimit(?Profile $profile, ?User $user = null): bool
    {
        $max = $this->getMaxListings($profile, $user);

        if ($max <= 0) {
            return false;
        }

        $userId = $profile?->user_id;
        if (! $userId) {
            return false;
        }

        $activeCount = Listing::where('user_id', $userId)
            ->whereIn('status', ['published', 'pending_admin'])
            ->count();

        return $activeCount >= $max;
    }

    /**
     * Types d'abonnement éligibles à la réception de notifications
     * (inclut 'free' si la promo est active).
     */
    public function notifiableSubscriptionTypes(): array
    {
        return $this->isPromoProFree()
            ? ['free', 'pro', 'premium']
            : ['pro', 'premium'];
    }

    public function getProPrice(): float
    {
        return (float) $this->setting('pro_price', 'PRO_PRICE', 30);
    }

    public function getPremiumPrice(): float
    {
        return (float) $this->setting('premium_price', 'PREMIUM_PRICE', 50);
    }

    /**
     * Délai de grâce (jours) avant de masquer les annonces excédentaires
     * d'un compte repassé à Free après expiration de son abonnement.
     */
    public function getGracePeriodDays(): int
    {
        return (int) $this->setting('subscription_grace_period_days', 'SUBSCRIPTION_GRACE_PERIOD_DAYS', 15);
    }

    /**
     * Désactive (soft, status = 'hidden') les annonces actives excédentaires
     * d'un profil Free au-delà de MAX_FREE_LISTINGS (0 = illimité, aucune action).
     * Partagé entre le downgrade manuel et le traitement planifié des expirations.
     * Retourne le nombre d'annonces désactivées.
     */
    public function deactivateExcessFreeListings(Profile $profile): int
    {
        $maxFreeListings = $this->getMaxFreeListings();

        if ($maxFreeListings <= 0) {
            return 0;
        }

        $activeListings = Listing::where('user_id', $profile->user_id)
            ->whereIn('status', ['published', 'pending_admin'])
            ->orderByDesc('updated_at')
            ->get();

        $deactivatedIds = [];
        if ($activeListings->count() > $maxFreeListings) {
            foreach ($activeListings->slice($maxFreeListings) as $listing) {
                $listing->update(['status' => 'hidden']);
                $deactivatedIds[] = $listing->id;
            }

            Log::info('Annonces excédentaires masquées (limite Free).', [
                'user_id' => $profile->user_id,
                'max_free_listings' => $maxFreeListings,
                'active_before' => $activeListings->count(),
                'deactivated_count' => count($deactivatedIds),
                'listing_ids' => $deactivatedIds,
            ]);
        }

        return count($deactivatedIds);
    }

    /**
     * Changement de profil par l'admin (upgrade / downgrade).
     */
    public function changeSubscription(User $user, string $type): Profile
    {
        if (! in_array($type, self::TYPES, true)) {
            throw new \InvalidArgumentException("Type d'abonnement invalide : {$type}");
        }

        $profile = $user->profile;

        if (! $profile) {
            throw new \RuntimeException('Profil introuvable pour cet utilisateur.');
        }

        $previousType = $profile->subscription_type;
        $profile->update(['subscription_type' => $type]);

        Log::info('Abonnement modifié manuellement par admin.', [
            'user_id' => $user->id,
            'previous_type' => $previousType,
            'new_type' => $type,
        ]);

        // Downgrade vers Free : purge immédiate des annonces excédentaires
        // (soft-desactivation). La limite 0 = illimité ne purge rien.
        if ($type === 'free') {
            $this->deactivateExcessFreeListings($profile);
        }

        return $profile->fresh();
    }

    /**
     * Désactivation temporaire par l'admin : bascule en Free en mémorisant
     * l'offre d'origine (paused_from_type) pour permettre la reprise.
     * Les annonces excédentaires sont masquées, comme après un downgrade.
     */
    public function pauseSubscription(User $user): Profile
    {
        $profile = $user->profile;

        if (! $profile) {
            throw new \RuntimeException('Profil introuvable pour cet utilisateur.');
        }

        if ($profile->subscription_type === 'free') {
            throw ValidationException::withMessages([
                'status' => 'Cet utilisateur est déjà sur le plan gratuit.',
            ]);
        }

        $profile->update([
            'paused_from_type' => $profile->subscription_type,
            'paused_at' => now(),
            'subscription_type' => 'free',
        ]);

        $this->deactivateExcessFreeListings($profile->fresh());

        return $profile->fresh();
    }

    /**
     * Reprise d'un abonnement mis en pause : restaure l'offre d'origine
     * si le paiement sous-jacent est encore valide.
     */
    public function resumeSubscription(User $user): Profile
    {
        $profile = $user->profile;

        if (! $profile || ! $profile->paused_from_type) {
            throw ValidationException::withMessages([
                'status' => 'Aucun abonnement en pause pour cet utilisateur.',
            ]);
        }

        $lastPayment = $this->getLatestPaidPayment($user->id);

        if (! $lastPayment || ! $lastPayment->expires_at || Carbon::parse($lastPayment->expires_at)->isPast()) {
            // Offre sous-jacente expirée pendant la pause : reprise impossible,
            // l'utilisateur doit repasser par un nouveau paiement.
            throw ValidationException::withMessages([
                'status' => 'Le paiement sous-jacent a expiré. Reprenez via un nouveau paiement.',
            ]);
        }

        $profile->update([
            'subscription_type' => $profile->paused_from_type,
            'paused_from_type' => null,
            'paused_at' => null,
        ]);

        return $profile->fresh();
    }

    /**
     * Traitement des expirations : rétrogradation des comptes dont le
     * paiement est expiré, puis purge des annonces excédentaires après
     * le délai de grâce. (Anciennement dans ProcessExpiredSubscriptions.)
     */
    public function processExpirations(): void
    {
        $gracePeriodDays = $this->getGracePeriodDays();

        $activeProfiles = Profile::whereIn('subscription_type', ['pro', 'premium'])->get();
        foreach ($activeProfiles as $profile) {
            $lastPayment = $this->getLatestPaidPayment($profile->user_id);

            // Un profil Pro/Premium sans paiement (ex: attribution manuelle admin)
            // ou sans date d'expiration ne doit jamais être rétrogradé automatiquement.
            if (! $lastPayment || ! $lastPayment->expires_at) {
                continue;
            }

            if (Carbon::parse($lastPayment->expires_at)->isPast()) {
                $previousType = $profile->subscription_type;
                $profile->update(['subscription_type' => 'free']);

                Log::info('Abonnement expiré : compte rétrogradé vers Free.', [
                    'user_id' => $profile->user_id,
                    'previous_type' => $previousType,
                    'payment_id' => $lastPayment->id ?? null,
                    'expires_at' => $lastPayment->expires_at,
                ]);
            }
        }

        $freeProfiles = Profile::where('subscription_type', 'free')->get();
        foreach ($freeProfiles as $profile) {
            $lastPayment = $this->getLatestPaidPayment($profile->user_id);
            $isGracePeriodOver = true;

            if ($lastPayment && $lastPayment->expires_at) {
                $expiresAt = Carbon::parse($lastPayment->expires_at);
                if ($expiresAt->copy()->addDays($gracePeriodDays)->isFuture()) {
                    $isGracePeriodOver = false;
                }
            }

            if ($isGracePeriodOver) {
                $this->deactivateExcessFreeListings($profile);
            }
        }
    }

    protected function getLatestPaidPayment(int $userId): ?object
    {
        return DB::table('payments')
            ->where('user_id', $userId)
            ->where('status', 'paid')
            ->orderByDesc('expires_at')
            ->first();
    }
}
