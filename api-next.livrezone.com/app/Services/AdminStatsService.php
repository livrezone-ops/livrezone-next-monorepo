<?php

namespace App\Services;

use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\Pool;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Agrège les statistiques d'administration sur N jours (à compter de minuit)
 * depuis la base métier MariaDB et l'API Umami auto-hébergée.
 */
class AdminStatsService
{
    public const TIMEZONE = 'Africa/Casablanca';

    public const ALLOWED_DAYS = [1, 7, 14, 30];

    public function getStats(int $days): array
    {
        $days = in_array($days, self::ALLOWED_DAYS, true) ? $days : 7;

        return Cache::remember("livrezone.admin.stats.days.{$days}", 60, function () use ($days) {
            $now = CarbonImmutable::now(self::TIMEZONE);
            $fromLocal = $now->subDays($days - 1)->startOfDay();

            return [
                'period' => [
                    'days' => $days,
                    'timezone' => self::TIMEZONE,
                    'from' => $fromLocal->toIso8601String(),
                    'to' => $now->toIso8601String(),
                ],
                'database' => $this->getDatabaseStats($fromLocal, $now),
                'umami' => $this->getUmamiStats($fromLocal, $now, $days),
            ];
        });
    }

    private function getDatabaseStats(CarbonImmutable $fromLocal, CarbonImmutable $now): array
    {
        $fromUtc = $fromLocal->utc();
        $toUtc = $now->utc();

        $totals = [
            'users' => (int) DB::table('users')->count(),
            'active_users' => (int) DB::table('users')->where('is_active', true)->count(),
            'listings' => (int) DB::table('listings')->whereNull('deleted_at')->count(),
            'published_listings' => (int) DB::table('listings')
                ->whereNull('deleted_at')
                ->whereIn('status', ['published', 'active'])
                ->count(),
            'orders' => (int) DB::table('orders')->count(),
            'books' => (int) DB::table('books')->count(),
        ];

        $userTimestamps = DB::table('users')
            ->whereBetween('created_at', [$fromUtc, $toUtc])
            ->pluck('created_at');

        $listingTimestamps = DB::table('listings')
            ->whereNull('deleted_at')
            ->whereBetween('created_at', [$fromUtc, $toUtc])
            ->pluck('created_at');

        $orderTimestamps = DB::table('orders')
            ->whereBetween('created_at', [$fromUtc, $toUtc])
            ->pluck('created_at');

        $dailyMap = [];
        $cursor = $fromLocal->startOfDay();
        $endDay = $now->startOfDay();
        while ($cursor->lte($endDay)) {
            $key = $cursor->toDateString();
            $dailyMap[$key] = [
                'date' => $key,
                'users' => 0,
                'listings' => 0,
                'orders' => 0,
            ];
            $cursor = $cursor->addDay();
        }

        $bucketIntoDaily = static function ($timestamps, string $field) use (&$dailyMap): void {
            foreach ($timestamps as $ts) {
                if (! $ts) {
                    continue;
                }
                $day = Carbon::parse($ts, 'UTC')->setTimezone(self::TIMEZONE)->toDateString();
                if (isset($dailyMap[$day])) {
                    $dailyMap[$day][$field]++;
                }
            }
        };

        $bucketIntoDaily($userTimestamps, 'users');
        $bucketIntoDaily($listingTimestamps, 'listings');
        $bucketIntoDaily($orderTimestamps, 'orders');

        $listingsByStatus = DB::table('listings')
            ->whereNull('deleted_at')
            ->selectRaw('status, COUNT(*) as count')
            ->groupBy('status')
            ->orderByDesc('count')
            ->get()
            ->map(fn ($row) => [
                'status' => (string) $row->status,
                'count' => (int) $row->count,
            ])
            ->values()
            ->all();

        $periodListingsTotal = $listingTimestamps->count();

        $distinctSellersPeriod = (int) DB::table('listings')
            ->whereNull('deleted_at')
            ->whereBetween('created_at', [$fromUtc, $toUtc])
            ->distinct()
            ->count('user_id');

        $publishedDistinctSellers = (int) DB::table('listings')
            ->whereNull('deleted_at')
            ->whereIn('status', ['published', 'active'])
            ->distinct()
            ->count('user_id');

        $topSellersRows = DB::table('listings')
            ->join('users', 'listings.user_id', '=', 'users.id')
            ->leftJoin('profiles', 'profiles.user_id', '=', 'users.id')
            ->whereNull('listings.deleted_at')
            ->whereBetween('listings.created_at', [$fromUtc, $toUtc])
            ->selectRaw('listings.user_id, users.name, profiles.nickname, COUNT(*) as count')
            ->groupBy('listings.user_id', 'users.name', 'profiles.nickname')
            ->orderByDesc('count')
            ->limit(10)
            ->get();

        $topSellers = $topSellersRows
            ->map(function ($row) use ($periodListingsTotal) {
                $count = (int) $row->count;

                return [
                    'user_id' => (int) $row->user_id,
                    'name' => (string) ($row->name ?? ''),
                    'nickname' => $row->nickname ? (string) $row->nickname : null,
                    'count' => $count,
                    'share_pct' => $periodListingsTotal > 0
                        ? round(($count / $periodListingsTotal) * 100, 1)
                        : 0.0,
                ];
            })
            ->values()
            ->all();

        $top1SharePct = $topSellers[0]['share_pct'] ?? 0.0;
        $top3Sum = collect($topSellers)->take(3)->sum('count');
        $top3SharePct = $periodListingsTotal > 0
            ? round(($top3Sum / $periodListingsTotal) * 100, 1)
            : 0.0;

        return [
            'totals' => $totals,
            'period' => [
                'users' => $userTimestamps->count(),
                'listings' => $periodListingsTotal,
                'orders' => $orderTimestamps->count(),
            ],
            'daily' => array_values($dailyMap),
            'listings_by_status' => $listingsByStatus,
            'listings_concentration' => [
                'distinct_sellers' => $distinctSellersPeriod,
                'published_distinct_sellers' => $publishedDistinctSellers,
                'top1_share_pct' => $top1SharePct,
                'top3_share_pct' => $top3SharePct,
                'top_sellers' => $topSellers,
            ],
        ];
    }

    private function getUmamiStats(CarbonImmutable $fromLocal, CarbonImmutable $now, int $days): array
    {
        $baseUrl = rtrim((string) config('services.umami.url'), '/');
        $websiteId = (string) config('services.umami.website_id');
        $username = (string) config('services.umami.username');
        $password = (string) config('services.umami.password');

        if ($baseUrl === '' || $websiteId === '' || $username === '' || $password === '') {
            return ['available' => false, 'error' => 'Configuration Umami manquante.'];
        }

        try {
            $token = $this->getUmamiToken($baseUrl, $username, $password);
            if ($token === null) {
                return ['available' => false, 'error' => 'Authentification Umami impossible.'];
            }

            $responses = $this->fetchUmamiPool($baseUrl, $websiteId, $token, $fromLocal, $now, $days);

            // Si le jeton en cache a expiré (401), on le régénère une fois.
            if ($responses['stats']->status() === 401) {
                Cache::forget('livrezone.umami.jwt');
                $token = $this->getUmamiToken($baseUrl, $username, $password, true);
                if ($token === null) {
                    return ['available' => false, 'error' => 'Jeton Umami expiré.'];
                }
                $responses = $this->fetchUmamiPool($baseUrl, $websiteId, $token, $fromLocal, $now, $days);
            }

            if (! $responses['stats']->successful()) {
                return ['available' => false, 'error' => 'Erreur API Umami ('.$responses['stats']->status().').'];
            }

            $stats = $responses['stats']->json() ?? [];
            $series = $responses['pageviews']->successful() ? ($responses['pageviews']->json() ?? []) : [];

            $normalizeMetrics = static fn ($res): array => $res->successful()
                ? collect($res->json() ?? [])
                    ->map(fn ($item) => [
                        'name' => (string) ($item['x'] ?? ''),
                        'count' => (int) ($item['y'] ?? 0),
                    ])
                    ->values()
                    ->all()
                : [];

            return [
                'available' => true,
                'unit' => $days === 1 ? 'hour' : 'day',
                'summary' => [
                    'pageviews' => (int) ($stats['pageviews'] ?? 0),
                    'visitors' => (int) ($stats['visitors'] ?? 0),
                    'visits' => (int) ($stats['visits'] ?? 0),
                    'bounces' => (int) ($stats['bounces'] ?? 0),
                    'totaltime' => (int) ($stats['totaltime'] ?? 0),
                    'comparison' => [
                        'pageviews' => (int) ($stats['comparison']['pageviews'] ?? 0),
                        'visitors' => (int) ($stats['comparison']['visitors'] ?? 0),
                        'visits' => (int) ($stats['comparison']['visits'] ?? 0),
                    ],
                ],
                'series' => [
                    'pageviews' => $series['pageviews'] ?? [],
                    'sessions' => $series['sessions'] ?? [],
                ],
                'top_pages' => $normalizeMetrics($responses['pages']),
                'top_referrers' => $normalizeMetrics($responses['referrers']),
                'top_countries' => $normalizeMetrics($responses['countries']),
                'devices' => $normalizeMetrics($responses['devices']),
                'events' => $normalizeMetrics($responses['events']),
            ];
        } catch (Throwable $e) {
            return ['available' => false, 'error' => 'Umami indisponible : '.$e->getMessage()];
        }
    }

    private function getUmamiToken(string $baseUrl, string $username, string $password, bool $forceRefresh = false): ?string
    {
        if (! $forceRefresh) {
            $cached = Cache::get('livrezone.umami.jwt');
            if (is_string($cached) && $cached !== '') {
                return $cached;
            }
        }

        $res = Http::timeout(5)->post("{$baseUrl}/api/auth/login", [
            'username' => $username,
            'password' => $password,
        ]);

        if (! $res->successful()) {
            return null;
        }

        $token = $res->json('token');
        if (! is_string($token) || $token === '') {
            return null;
        }

        Cache::put('livrezone.umami.jwt', $token, now()->addHours(8));

        return $token;
    }

    private function fetchUmamiPool(
        string $baseUrl,
        string $websiteId,
        string $token,
        CarbonImmutable $fromLocal,
        CarbonImmutable $now,
        int $days
    ): array {
        $startAt = $fromLocal->getTimestampMs();
        $endAt = $now->getTimestampMs();
        $unit = $days === 1 ? 'hour' : 'day';
        $prefix = "{$baseUrl}/api/websites/{$websiteId}";

        return Http::pool(fn (Pool $pool) => [
            $pool->as('stats')->withToken($token)->timeout(5)->get("{$prefix}/stats", [
                'startAt' => $startAt,
                'endAt' => $endAt,
            ]),
            $pool->as('pageviews')->withToken($token)->timeout(5)->get("{$prefix}/pageviews", [
                'startAt' => $startAt,
                'endAt' => $endAt,
                'unit' => $unit,
                'timezone' => self::TIMEZONE,
            ]),
            $pool->as('pages')->withToken($token)->timeout(5)->get("{$prefix}/metrics", [
                'startAt' => $startAt,
                'endAt' => $endAt,
                'type' => 'path',
                'limit' => 10,
            ]),
            $pool->as('referrers')->withToken($token)->timeout(5)->get("{$prefix}/metrics", [
                'startAt' => $startAt,
                'endAt' => $endAt,
                'type' => 'referrer',
                'limit' => 10,
            ]),
            $pool->as('countries')->withToken($token)->timeout(5)->get("{$prefix}/metrics", [
                'startAt' => $startAt,
                'endAt' => $endAt,
                'type' => 'country',
                'limit' => 10,
            ]),
            $pool->as('devices')->withToken($token)->timeout(5)->get("{$prefix}/metrics", [
                'startAt' => $startAt,
                'endAt' => $endAt,
                'type' => 'device',
                'limit' => 5,
            ]),
            $pool->as('events')->withToken($token)->timeout(5)->get("{$prefix}/metrics", [
                'startAt' => $startAt,
                'endAt' => $endAt,
                'type' => 'event',
                'limit' => 15,
            ]),
        ]);
    }
}
