<?php

namespace Tests\Unit;

use App\Services\CloudflareCacheService;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class CloudflareCacheServiceTest extends TestCase
{
    public function test_purge_book_covers_builds_deduplicated_urls_and_calls_cloudflare(): void
    {
        config()->set('services.cloudflare.zone_id', 'zone-123');
        config()->set('services.cloudflare.purge_token', 'purge-tok-xyz');
        config()->set('livrezone.book_covers_url', 'https://api-next.livrezone.com/book-cover-proxy');

        Http::fake([
            'https://api.cloudflare.com/client/v4/zones/zone-123/purge_cache' => Http::response([
                'success' => true,
                'errors' => [],
            ], 200),
        ]);

        $service = new CloudflareCacheService;
        $ok = $service->purgeBookCovers([
            '9782917897751.webp',
            'originals/9782917897751.jpg',
            'covers/users/ignored-upload.webp',
            'https://example.com/ignored.jpg',
            null,
            '',
        ]);

        $this->assertTrue($ok);

        Http::assertSent(function (Request $request): bool {
            $files = $request['files'] ?? [];

            return $request->url() === 'https://api.cloudflare.com/client/v4/zones/zone-123/purge_cache'
                && $request->hasHeader('Authorization', 'Bearer purge-tok-xyz')
                && $files === [
                    'https://api-next.livrezone.com/book-cover-proxy/9782917897751.webp',
                    'https://api-next.livrezone.com/book-cover-proxy/thumbnails/160/9782917897751.webp',
                    'https://api-next.livrezone.com/book-cover-proxy/thumbnails/320/9782917897751.webp',
                    'https://api-next.livrezone.com/book-cover-proxy/9782917897751.jpg',
                ];
        });
    }

    public function test_purge_book_covers_skips_when_cloudflare_credentials_are_missing(): void
    {
        config()->set('services.cloudflare.zone_id', '');
        config()->set('services.cloudflare.purge_token', '');
        config()->set('services.cloudflare.api_token', '');

        Http::fake();

        $service = new CloudflareCacheService;
        $this->assertFalse($service->purgeBookCovers(['9782917897751.webp']));

        Http::assertNothingSent();
    }

    public function test_purge_book_covers_logs_warning_and_returns_false_on_api_error(): void
    {
        config()->set('services.cloudflare.zone_id', 'zone-123');
        config()->set('services.cloudflare.purge_token', 'purge-tok-xyz');
        config()->set('livrezone.book_covers_url', 'https://api-next.livrezone.com/book-cover-proxy');

        Http::fake([
            'https://api.cloudflare.com/client/v4/zones/zone-123/purge_cache' => Http::response([
                'success' => false,
                'errors' => [['code' => 10000, 'message' => 'Authentication error']],
            ], 403),
        ]);

        Log::shouldReceive('warning')->once();

        $service = new CloudflareCacheService;
        $this->assertFalse($service->purgeBookCovers(['9782917897751.webp']));
    }
}
