<?php

namespace App\Providers;

use App\Models\Listing;
use App\Observers\ListingObserver;
use App\Policies\ListingPolicy;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Gate::policy(Listing::class, ListingPolicy::class);

        Listing::observe(ListingObserver::class);

        RateLimiter::for('catalogue', fn (Request $request) => $this->resolveCatalogueRateLimit(
            $request,
            (int) config('livrezone.anti_scraping.max_requests_per_minute'),
            120,
            'catalogue'
        ));

        // Autocomplétion typeahead (max 8 titres via Meilisearch) : plafond séparé
        // pour ne pas consommer le quota catalogue pendant la saisie d'un ISBN.
        RateLimiter::for('autocomplete', fn (Request $request) => $this->resolveCatalogueRateLimit(
            $request,
            max(60, (int) config('livrezone.anti_scraping.max_requests_per_minute')),
            120,
            'autocomplete'
        ));

        // Sitemaps XML + annuaire éditeurs : consommés par le serveur Next (et
        // Google ne les télécharge jamais directement). Le SSR Docker (172.17.x)
        // doit être exempté comme pour le catalogue, sinon les pages /books/editeurs/*
        // reçoivent 429 → faux 404 quand Next.js dépasse 60 req/min.
        RateLimiter::for('sitemap', function (Request $request) {
            if ($this->isInternalIp($request)) {
                return Limit::none();
            }

            return Limit::perMinute(60)->by($request->ip());
        });

        // Anti brute-force (login) et anti bombing/énumération (forgot-password).
        // Clé = email + IP : sans trustProxies configuré (chaîne Cloudflare → Caddy →
        // php-fpm), l'IP vue par Laravel est celle du proxy et est partagée par tous
        // les clients — une limite par IP seule verrouillerait collectivement tout le
        // site. La clé email+IP ne bride que les tentatives visant un compte précis
        // (5 tentatives/min). Une limite par IP seule ne sera envisageable qu'après
        // configuration de trustProxies (décision propriétaire, cf. .agents/AGENTS.md).
        RateLimiter::for('auth', function (Request $request) {
            return Limit::perMinute(5)->by($request->string('email').'|'.$request->ip());
        });
    }

    /**
     * Calcule la limite anti-scraping pour le catalogue ou l'autocomplétion :
     * - trafic interne (SSR / LAN) exempté ;
     * - utilisateurs connectés (Sanctum) sur quota élargi ;
     * - visiteurs anonymes sur le plafond public par IP.
     */
    private function resolveCatalogueRateLimit(
        Request $request,
        int $anonymousPerMinute,
        int $authenticatedPerMinute,
        string $bucket
    ): Limit {
        if (! config('livrezone.anti_scraping.enabled')) {
            return Limit::none();
        }

        // Trafic interne = jamais un visiteur : le SSR du front (fetch
        // serveur → API via le LAN) et les postes du LAN partagent une
        // poignée d'IPs privées — les brider tuerait le site, pas les bots.
        if ($this->isInternalIp($request)) {
            return Limit::none();
        }

        if ($user = $request->user('sanctum')) {
            return Limit::perMinute($authenticatedPerMinute)->by("{$bucket}:user:{$user->id}");
        }

        return Limit::perMinute($anonymousPerMinute)->by("{$bucket}:ip:{$request->ip()}");
    }

    /**
     * Retourne true si l'IP cliente est vide, privée (LAN / Docker) ou réservée.
     */
    private function isInternalIp(Request $request): bool
    {
        $ip = (string) $request->ip();

        return $ip === '' || ! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
    }
}
