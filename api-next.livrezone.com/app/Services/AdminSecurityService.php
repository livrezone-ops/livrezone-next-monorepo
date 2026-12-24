<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Récupère et agrège les statistiques de sécurité et de trafic depuis
 * l'API GraphQL Cloudflare (plan Free) pour le tableau de bord admin.
 */
class AdminSecurityService
{
    public const TIMEZONE = 'Africa/Casablanca';

    public const ALLOWED_DAYS = [1, 7, 14, 30];

    private const GRAPHQL_ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';

    /**
     * Retourne les statistiques Cloudflare consolidées sur N jours glissants (1, 7, 14 ou 30).
     */
    public function getSecurityStats(int $days): array
    {
        $days = in_array($days, self::ALLOWED_DAYS, true) ? $days : 7;

        return Cache::remember("livrezone.admin.security.days.{$days}", 60, function () use ($days) {
            return $this->fetchFromCloudflare($days);
        });
    }

    private function fetchFromCloudflare(int $days): array
    {
        $nowLocal = CarbonImmutable::now(self::TIMEZONE);
        $fromLocal = $nowLocal->subDays($days - 1)->startOfDay();
        $fromUtc = $fromLocal->utc();
        $toUtc = $nowLocal->utc();

        $period = [
            'days' => $days,
            'timezone' => self::TIMEZONE,
            'from' => $fromLocal->toIso8601String(),
            'to' => $nowLocal->toIso8601String(),
        ];

        $zoneId = (string) config('services.cloudflare.zone_id');
        $apiToken = (string) config('services.cloudflare.api_token');

        if ($zoneId === '' || $apiToken === '') {
            return [
                'available' => false,
                'period' => $period,
                'error' => 'CLOUDFLARE_ZONE_ID ou CLOUDFLARE_API_TOKEN non configuré dans .env.',
            ];
        }

        $hourlyMode = $days === 1;
        $query = $this->buildGraphQlQuery(
            $zoneId,
            $fromUtc->format('Y-m-d\TH:i:s\Z'),
            $toUtc->format('Y-m-d\TH:i:s\Z'),
            $fromUtc->format('Y-m-d'),
            $hourlyMode
        );

        try {
            $res = Http::withToken($apiToken)
                ->timeout(12)
                ->withHeaders(['User-Agent' => 'livrezone-admin-security/1.0'])
                ->post(self::GRAPHQL_ENDPOINT, ['query' => $query]);

            if (! $res->successful()) {
                return [
                    'available' => false,
                    'period' => $period,
                    'error' => 'Erreur HTTP Cloudflare : '.$res->status(),
                ];
            }

            $json = $res->json();
            if (! empty($json['errors'])) {
                $msg = $json['errors'][0]['message'] ?? 'Erreur GraphQL Cloudflare';

                return [
                    'available' => false,
                    'period' => $period,
                    'error' => $msg,
                ];
            }

            $zone = $json['data']['viewer']['zones'][0] ?? null;
            if (! is_array($zone)) {
                return [
                    'available' => false,
                    'period' => $period,
                    'error' => 'Aucune donnée retournée pour cette Zone ID.',
                ];
            }

            return $this->normalizeZonePayload($zone, $period, $hourlyMode);
        } catch (Throwable $e) {
            return [
                'available' => false,
                'period' => $period,
                'error' => 'Cloudflare indisponible : '.$e->getMessage(),
            ];
        }
    }

    private function buildGraphQlQuery(
        string $zoneId,
        string $sinceIso,
        string $untilIso,
        string $sinceDate,
        bool $hourlyMode
    ): string {
        $httpField = $hourlyMode
            ? "httpRequests1hGroups(limit: 48, filter: {datetime_geq: \"{$sinceIso}\", datetime_lt: \"{$untilIso}\"}, orderBy: [datetime_ASC]) { dimensions { datetime } sum { requests pageViews cachedRequests threats countryMap { clientCountryName requests threats } } }"
            : "httpRequests1dGroups(limit: 35, filter: {date_geq: \"{$sinceDate}\"}, orderBy: [date_ASC]) { dimensions { date } sum { requests pageViews cachedRequests threats countryMap { clientCountryName requests threats } } }";

        $fwBucket = $hourlyMode ? 'datetimeHour' : 'date';
        $fwField = "firewallEventsAdaptiveByTimeGroups(limit: 500, filter: {datetime_geq: \"{$sinceIso}\", datetime_lt: \"{$untilIso}\"}, orderBy: [{$fwBucket}_ASC, count_DESC]) { count dimensions { {$fwBucket} description } }";

        return "{ viewer { zones(filter: {zoneTag: \"{$zoneId}\"}) { {$httpField} {$fwField} } } }";
    }

    private function normalizeZonePayload(array $zone, array $period, bool $hourlyMode): array
    {
        $httpGroups = $hourlyMode
            ? ($zone['httpRequests1hGroups'] ?? [])
            : ($zone['httpRequests1dGroups'] ?? []);
        $fwGroups = $zone['firewallEventsAdaptiveByTimeGroups'] ?? [];

        $totalRequests = 0;
        $pageViews = 0;
        $cachedRequests = 0;
        $threats = 0;
        $seriesMap = [];
        $countryMap = [];

        foreach ($httpGroups as $row) {
            $bucket = (string) ($hourlyMode
                ? ($row['dimensions']['datetime'] ?? '')
                : ($row['dimensions']['date'] ?? ''));
            $sum = $row['sum'] ?? [];

            $req = (int) ($sum['requests'] ?? 0);
            $pv = (int) ($sum['pageViews'] ?? 0);
            $cached = (int) ($sum['cachedRequests'] ?? 0);
            $thr = (int) ($sum['threats'] ?? 0);

            $totalRequests += $req;
            $pageViews += $pv;
            $cachedRequests += $cached;
            $threats += $thr;

            if ($bucket !== '') {
                $seriesMap[$bucket] = [
                    'bucket' => $bucket,
                    'requests' => $req,
                    'threats' => $thr,
                    'firewall_events' => 0,
                ];
            }

            foreach (($sum['countryMap'] ?? []) as $c) {
                $code = (string) ($c['clientCountryName'] ?? '?');
                if (! isset($countryMap[$code])) {
                    $countryMap[$code] = ['country' => $code, 'requests' => 0, 'threats' => 0];
                }
                $countryMap[$code]['requests'] += (int) ($c['requests'] ?? 0);
                $countryMap[$code]['threats'] += (int) ($c['threats'] ?? 0);
            }
        }

        $totalFirewallEvents = 0;
        $byRuleMap = [];
        $rawFirewallGroups = [];

        foreach ($fwGroups as $row) {
            $count = (int) ($row['count'] ?? 0);
            $bucket = (string) ($hourlyMode
                ? ($row['dimensions']['datetimeHour'] ?? '')
                : ($row['dimensions']['date'] ?? ''));
            $rule = (string) ($row['dimensions']['description'] ?? '');
            $ruleLabel = $rule !== '' ? $rule : 'Bot Fight Mode';

            $totalFirewallEvents += $count;
            $byRuleMap[$ruleLabel] = ($byRuleMap[$ruleLabel] ?? 0) + $count;

            if ($bucket !== '') {
                if (! isset($seriesMap[$bucket])) {
                    $seriesMap[$bucket] = [
                        'bucket' => $bucket,
                        'requests' => 0,
                        'threats' => 0,
                        'firewall_events' => 0,
                    ];
                }
                $seriesMap[$bucket]['firewall_events'] += $count;
            }

            $rawFirewallGroups[] = [
                'bucket' => $bucket,
                'rule' => $ruleLabel,
                'count' => $count,
            ];
        }

        arsort($byRuleMap);
        $byRule = [];
        foreach ($byRuleMap as $ruleName => $count) {
            $byRule[] = [
                'rule' => $ruleName,
                'count' => $count,
                'share_pct' => $totalFirewallEvents > 0
                    ? round(($count / $totalFirewallEvents) * 100, 1)
                    : 0.0,
            ];
        }

        ksort($seriesMap);

        usort($countryMap, fn (array $a, array $b) => $b['requests'] <=> $a['requests']);

        return [
            'available' => true,
            'unit' => $hourlyMode ? 'hour' : 'day',
            'period' => $period,
            'generated_at' => CarbonImmutable::now(self::TIMEZONE)->toIso8601String(),
            'summary' => [
                'total_requests' => $totalRequests,
                'page_views' => $pageViews,
                'cached_requests' => $cachedRequests,
                'cache_hit_pct' => $totalRequests > 0
                    ? round(($cachedRequests / $totalRequests) * 100, 1)
                    : 0.0,
                'threats' => $threats,
                'firewall_events' => $totalFirewallEvents,
            ],
            'by_rule' => $byRule,
            'series' => array_values($seriesMap),
            'top_countries' => array_slice(array_values($countryMap), 0, 20),
            'raw_firewall_groups' => $rawFirewallGroups,
        ];
    }
}
