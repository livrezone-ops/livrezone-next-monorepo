<?php

namespace App\Services;

use App\Models\Listing;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Invalidation ciblée du cache Cloudflare Edge (API purge_cache) lorsqu'une
 * couverture du catalogue est remplacée tout en conservant la même URL ISBN.
 */
class CloudflareCacheService
{
    private const MAX_FILES_PER_REQUEST = 30;

    /**
     * Purge les URLs publiques (original + miniatures) d'une ou plusieurs couvertures catalogue.
     *
     * @param  array<int, string|null>  $coverPaths
     */
    public function purgeBookCovers(array $coverPaths): bool
    {
        return $this->purgeUrls($this->buildBookCoverUrls($coverPaths));
    }

    /**
     * Construit les URLs publiques exactes (original proxy + miniatures) à purger.
     *
     * @param  array<int, string|null>  $coverPaths
     * @return array<int, string>
     */
    public function buildBookCoverUrls(array $coverPaths): array
    {
        $baseUrl = rtrim((string) (config('livrezone.book_covers_url') ?: url('/book-cover-proxy')), '/');
        if ($baseUrl === '' || ! preg_match('#^https?://#i', $baseUrl)) {
            return [];
        }

        $urls = [];

        foreach ($coverPaths as $rawPath) {
            $path = trim((string) $rawPath);
            if ($path === ''
                || preg_match('#^https?://#i', $path)
                || Listing::isUserUploadedCover($path)
            ) {
                continue;
            }

            $filename = ltrim(str_replace('originals/', '', $path), '/');
            if ($filename === '') {
                continue;
            }

            $urls[] = "{$baseUrl}/{$filename}";

            $webpName = preg_replace('/\.(jpg|jpeg|png)$/i', '.webp', $filename);
            foreach (ThumbnailService::SIZES as $size) {
                $urls[] = "{$baseUrl}/thumbnails/{$size}/{$webpName}";
            }
        }

        return array_values(array_unique($urls));
    }

    /**
     * Envoie une purge ciblée par URLs à l'API Cloudflare.
     * Ne lève jamais d'exception pour ne pas bloquer l'enregistrement métier.
     *
     * @param  array<int, string>  $urls
     */
    public function purgeUrls(array $urls): bool
    {
        $zoneId = trim((string) config('services.cloudflare.zone_id'));
        $token = trim((string) (config('services.cloudflare.purge_token') ?: config('services.cloudflare.api_token')));

        if ($zoneId === '' || $token === '') {
            return false;
        }

        $validUrls = array_values(array_unique(array_filter(
            $urls,
            static fn ($u): bool => is_string($u) && (bool) preg_match('#^https?://#i', $u)
        )));

        if ($validUrls === []) {
            return false;
        }

        $allSucceeded = true;

        foreach (array_chunk($validUrls, self::MAX_FILES_PER_REQUEST) as $chunk) {
            try {
                $resp = Http::timeout(8)
                    ->withToken($token)
                    ->acceptJson()
                    ->post("https://api.cloudflare.com/client/v4/zones/{$zoneId}/purge_cache", [
                        'files' => $chunk,
                    ]);

                if (! $resp->successful() || $resp->json('success') !== true) {
                    $allSucceeded = false;
                    Log::warning('CloudflareCacheService: purge_cache refused', [
                        'status' => $resp->status(),
                        'errors' => $resp->json('errors'),
                        'files' => $chunk,
                    ]);
                }
            } catch (\Throwable $e) {
                $allSucceeded = false;
                Log::warning('CloudflareCacheService: '.$e->getMessage(), [
                    'files' => $chunk,
                ]);
            }
        }

        return $allSucceeded;
    }
}
