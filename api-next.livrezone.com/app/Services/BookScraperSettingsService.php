<?php

namespace App\Services;

use App\Models\Setting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;

/**
 * Gère le stockage sécurisé et la lecture des réglages du microservice book-scraper
 * et de l'enrichissement IA (clés API chiffrées en base, sources configurables).
 */
class BookScraperSettingsService
{
    public const KEY_GOOGLE_API_KEY = 'book_scraper_google_api_key';

    public const KEY_GEMINI_API_KEY = 'book_scraper_gemini_api_key';

    public const KEY_GEMINI_MODEL = 'book_scraper_gemini_model';

    public const KEY_TIMEOUT_SECONDS = 'book_scraper_timeout_seconds';

    public const KEY_SOURCES = 'book_scraper_sources';

    private const CACHE_PREFIX = 'livrezone.book_scraper.';

    /**
     * Sources natives disponibles dans le microservice Python.
     *
     * @return array<int, array<string, mixed>>
     */
    public function defaultSources(): array
    {
        return [
            [
                'id' => 'google_books',
                'name' => 'Google Books API',
                'enabled' => true,
                'priority' => 10,
                'type' => 'native',
                'url_template' => null,
                'headers' => [],
                'selectors' => [],
            ],
            [
                'id' => 'open_library',
                'name' => 'Open Library',
                'enabled' => true,
                'priority' => 20,
                'type' => 'native',
                'url_template' => null,
                'headers' => [],
                'selectors' => [],
            ],
            [
                'id' => 'sudoc_abes',
                'name' => 'SUDOC (ABES)',
                'enabled' => true,
                'priority' => 25,
                'type' => 'native',
                'url_template' => null,
                'headers' => [],
                'selectors' => [],
            ],
            [
                'id' => 'bnf_sru',
                'name' => 'BnF Catalogue (SRU)',
                'enabled' => true,
                'priority' => 30,
                'type' => 'native',
                'url_template' => null,
                'headers' => [],
                'selectors' => [],
            ],
            [
                'id' => 'amazon_covers',
                'name' => 'Amazon Covers CDN',
                'enabled' => true,
                'priority' => 35,
                'type' => 'native',
                'url_template' => null,
                'headers' => [],
                'selectors' => [],
            ],
            [
                'id' => 'apple_books',
                'name' => 'Apple Books (Couvertures HD)',
                'enabled' => true,
                'priority' => 40,
                'type' => 'native',
                'url_template' => null,
                'headers' => [],
                'selectors' => [],
            ],
            [
                'id' => 'loc_sru',
                'name' => 'Library of Congress (SRU)',
                'enabled' => true,
                'priority' => 50,
                'type' => 'native',
                'url_template' => null,
                'headers' => [],
                'selectors' => [],
            ],
        ];
    }

    /**
     * Retourne les réglages destinés à l'interface admin (tous les secrets sont masqués).
     *
     * @return array<string, mixed>
     */
    public function getPublicSettings(): array
    {
        $googleKey = $this->getDecryptedSecret(self::KEY_GOOGLE_API_KEY) ?? env('GOOGLE_BOOKS_API_KEY');
        $geminiKey = $this->getDecryptedSecret(self::KEY_GEMINI_API_KEY) ?? env('GEMINI_API_KEY');
        $sources = $this->getRawSources();

        $publicSources = array_map(function (array $src): array {
            $plainKey = $this->decryptValue($src['api_key_encrypted'] ?? null);
            unset($src['api_key_encrypted']);

            return [
                'id' => $src['id'],
                'name' => $src['name'],
                'enabled' => (bool) ($src['enabled'] ?? true),
                'priority' => (int) ($src['priority'] ?? 100),
                'type' => ($src['type'] ?? 'native') === 'builtin' ? 'native' : ($src['type'] ?? 'native'),
                'url_template' => $src['url_template'] ?? null,
                'has_api_key' => ! empty($plainKey),
                'api_key_masked' => $this->maskSecret($plainKey),
                'headers' => $src['headers'] ?? [],
                'selectors' => $src['selectors'] ?? [],
            ];
        }, $sources);

        usort($publicSources, fn ($a, $b) => $a['priority'] <=> $b['priority']);

        return [
            'has_google_books_api_key' => ! empty($googleKey),
            'google_books_api_key_masked' => $this->maskSecret($googleKey),
            'has_gemini_api_key' => ! empty($geminiKey),
            'gemini_api_key_masked' => $this->maskSecret($geminiKey),
            'gemini_model' => $this->getSetting(self::KEY_GEMINI_MODEL, env('GEMINI_MODEL', 'gemini-2.5-flash')),
            'timeout_seconds' => (int) $this->getSetting(self::KEY_TIMEOUT_SECONDS, 15),
            'sources' => $publicSources,
            'service_url' => config('services.book_scraper.url'),
            'has_internal_token' => ! empty(config('services.book_scraper.token')),
        ];
    }

    /**
     * Retourne la configuration complète déchiffrée pour appeler le microservice Python.
     * Ne jamais exposer directement cette réponse au frontend.
     *
     * @return array<string, mixed>
     */
    public function getRuntimeConfig(): array
    {
        $googleKey = $this->getDecryptedSecret(self::KEY_GOOGLE_API_KEY) ?? env('GOOGLE_BOOKS_API_KEY');
        $geminiKey = $this->getDecryptedSecret(self::KEY_GEMINI_API_KEY) ?? env('GEMINI_API_KEY');
        $sources = $this->getRawSources();

        $runtimeSources = array_map(function (array $src): array {
            $plainKey = $this->decryptValue($src['api_key_encrypted'] ?? null);

            return [
                'id' => $src['id'],
                'name' => $src['name'],
                'enabled' => (bool) ($src['enabled'] ?? true),
                'priority' => (int) ($src['priority'] ?? 100),
                'type' => ($src['type'] ?? 'native') === 'builtin' ? 'native' : ($src['type'] ?? 'native'),
                'url_template' => $src['url_template'] ?? null,
                'api_key' => $plainKey ?: null,
                'headers' => (object) ($src['headers'] ?? []),
                'selectors' => (object) ($src['selectors'] ?? []),
            ];
        }, $sources);

        usort($runtimeSources, fn ($a, $b) => $a['priority'] <=> $b['priority']);

        return [
            'tokens' => [
                'google_books_api_key' => $googleKey ?: null,
                'gemini_api_key' => $geminiKey ?: null,
                'gemini_model' => $this->getSetting(self::KEY_GEMINI_MODEL, env('GEMINI_MODEL', 'gemini-2.5-flash')),
            ],
            'timeout_seconds' => (int) $this->getSetting(self::KEY_TIMEOUT_SECONDS, 15),
            'sources' => $runtimeSources,
        ];
    }

    /**
     * Met à jour les paramètres envoyés depuis l'onglet admin.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateSettings(array $data): array
    {
        if (! empty($data['clear_google_books_api_key'])) {
            $this->deleteSetting(self::KEY_GOOGLE_API_KEY);
        } elseif (! empty($data['google_books_api_key'])) {
            $this->putEncryptedSecret(self::KEY_GOOGLE_API_KEY, trim((string) $data['google_books_api_key']));
        }

        if (! empty($data['clear_gemini_api_key'])) {
            $this->deleteSetting(self::KEY_GEMINI_API_KEY);
        } elseif (! empty($data['gemini_api_key'])) {
            $this->putEncryptedSecret(self::KEY_GEMINI_API_KEY, trim((string) $data['gemini_api_key']));
        }

        if (array_key_exists('gemini_model', $data) && trim((string) $data['gemini_model']) !== '') {
            $this->putSetting(self::KEY_GEMINI_MODEL, trim((string) $data['gemini_model']));
        }

        if (array_key_exists('timeout_seconds', $data) && $data['timeout_seconds'] !== null) {
            $timeout = max(3, min(45, (int) $data['timeout_seconds']));
            $this->putSetting(self::KEY_TIMEOUT_SECONDS, (string) $timeout);
        }

        if (isset($data['sources']) && is_array($data['sources'])) {
            $existingById = collect($this->getRawSources())->keyBy('id');
            $normalized = [];

            foreach ($data['sources'] as $idx => $rawSource) {
                if (! is_array($rawSource)) {
                    continue;
                }

                $rawId = trim((string) ($rawSource['id'] ?? ''));
                $name = trim((string) ($rawSource['name'] ?? ''));
                $id = $rawId !== '' ? Str::slug($rawId, '_') : Str::slug($name ?: 'source_'.($idx + 1), '_');
                if ($id === '') {
                    continue;
                }

                $prev = $existingById->get($id, []);
                $incomingType = (string) ($rawSource['type'] ?? 'native');
                if ($incomingType === 'builtin') {
                    $incomingType = 'native';
                }
                $type = in_array($incomingType, ['native', 'custom_json', 'custom_html'], true)
                    ? $incomingType
                    : 'native';

                $encryptedSourceKey = $prev['api_key_encrypted'] ?? null;
                if (! empty($rawSource['clear_api_key'])) {
                    $encryptedSourceKey = null;
                } elseif (! empty($rawSource['api_key'])) {
                    $encryptedSourceKey = Crypt::encryptString(trim((string) $rawSource['api_key']));
                }

                $headers = [];
                if (isset($rawSource['headers']) && is_array($rawSource['headers'])) {
                    foreach ($rawSource['headers'] as $hk => $hv) {
                        $hk = trim((string) $hk);
                        $hv = trim((string) $hv);
                        if ($hk !== '' && $hv !== '') {
                            $headers[$hk] = $hv;
                        }
                    }
                }

                $selectors = [];
                if (isset($rawSource['selectors']) && is_array($rawSource['selectors'])) {
                    foreach ($rawSource['selectors'] as $sk => $sv) {
                        $sk = trim((string) $sk);
                        $sv = trim((string) $sv);
                        if ($sk !== '' && $sv !== '') {
                            $selectors[$sk] = $sv;
                        }
                    }
                }

                $normalized[] = [
                    'id' => $id,
                    'name' => $name !== '' ? $name : $id,
                    'enabled' => (bool) ($rawSource['enabled'] ?? true),
                    'priority' => (int) ($rawSource['priority'] ?? (($idx + 1) * 10)),
                    'type' => $type,
                    'url_template' => isset($rawSource['url_template']) && trim((string) $rawSource['url_template']) !== ''
                        ? trim((string) $rawSource['url_template'])
                        : null,
                    'api_key_encrypted' => $encryptedSourceKey,
                    'headers' => $headers,
                    'selectors' => $selectors,
                ];
            }

            if ($normalized !== []) {
                $this->putSetting(self::KEY_SOURCES, json_encode($normalized, JSON_UNESCAPED_UNICODE));
            }
        }

        return $this->getPublicSettings();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function getRawSources(): array
    {
        $raw = $this->getSetting(self::KEY_SOURCES, null);
        if (! is_string($raw) || $raw === '') {
            return $this->defaultSources();
        }

        $decoded = json_decode($raw, true);
        if (! is_array($decoded) || $decoded === []) {
            return $this->defaultSources();
        }

        $existingIds = array_column($decoded, 'id');
        foreach ($this->defaultSources() as $builtin) {
            if (! in_array($builtin['id'], $existingIds, true)) {
                $decoded[] = $builtin;
            }
        }

        return $decoded;
    }

    private function getSetting(string $key, mixed $default): mixed
    {
        return Cache::rememberForever(self::CACHE_PREFIX.$key, function () use ($key, $default) {
            try {
                $row = Setting::find($key);
            } catch (\Throwable) {
                return $default;
            }

            return ($row !== null && $row->value !== null && $row->value !== '') ? $row->value : $default;
        });
    }

    private function putSetting(string $key, string $value): void
    {
        Setting::updateOrCreate(['key' => $key], ['value' => $value]);
        Cache::forget(self::CACHE_PREFIX.$key);
    }

    private function deleteSetting(string $key): void
    {
        Setting::where('key', $key)->delete();
        Cache::forget(self::CACHE_PREFIX.$key);
    }

    private function putEncryptedSecret(string $key, string $plain): void
    {
        $this->putSetting($key, Crypt::encryptString($plain));
    }

    private function getDecryptedSecret(string $key): ?string
    {
        $raw = $this->getSetting($key, null);

        return $this->decryptValue(is_string($raw) ? $raw : null);
    }

    private function decryptValue(?string $encrypted): ?string
    {
        if (! $encrypted) {
            return null;
        }

        try {
            return Crypt::decryptString($encrypted);
        } catch (\Throwable) {
            return null;
        }
    }

    private function maskSecret(?string $secret): ?string
    {
        if (! $secret) {
            return null;
        }

        $len = mb_strlen($secret);
        if ($len <= 8) {
            return str_repeat('•', $len);
        }

        return mb_substr($secret, 0, 4).str_repeat('•', min(12, $len - 8)).mb_substr($secret, -4);
    }
}
