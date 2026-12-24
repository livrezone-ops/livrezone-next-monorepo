<?php

namespace Tests\Feature;

use App\Models\City;
use App\Models\Listing;
use App\Models\Profile;
use App\Models\User;
use App\Services\WhatsAppBotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WhatsAppWebhookBotTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'scout.driver' => 'null',
            'app.frontend_url' => 'https://livrezone.com',
            'services.whatsapp.enabled' => true,
            'services.whatsapp.bot_enabled' => true,
            'services.whatsapp.humanize_delay' => false,
            'services.whatsapp.api_url' => 'http://evolution-api.test',
            'services.whatsapp.api_key' => 'test-key',
            'services.whatsapp.instance' => 'livrezone',
            'services.whatsapp.webhook_secret' => 'test-webhook-secret',
        ]);
    }

    private function createSellerWithProfile(string $nickname = 'librairie-atlas', string $cityName = 'Salé', ?string $phone = '0612345678'): User
    {
        $user = User::factory()->create(['name' => 'Librairie Atlas']);
        $city = City::query()->firstOrCreate(['name' => $cityName]);

        Profile::withoutSyncingToSearch(fn () => Profile::create([
            'user_id' => $user->id,
            'nickname' => $nickname,
            'profile_type' => 'librairie',
            'subscription_type' => 'pro',
            'city_id' => $city->id,
            'phone' => $phone,
            'has_whatsapp' => true,
        ]));

        return $user;
    }

    private function createListing(User $seller, array $overrides = []): Listing
    {
        return Listing::withoutSyncingToSearch(fn () => Listing::create(array_merge([
            'user_id' => $seller->id,
            'listing_type' => 'single',
            'title' => 'Collection Complète Akira',
            'isbn_13' => '9782723499999',
            'book_condition' => 'occas',
            'price' => 1000,
            'discount_price' => 900,
            'currency' => 'MAD',
            'quantity' => 1,
            'status' => 'published',
            'published_at' => now(),
        ], $overrides)));
    }

    private function evolutionWebhookPayload(array $dataOverrides = [], string $event = 'messages.upsert'): array
    {
        return [
            'event' => $event,
            'instance' => 'livrezone',
            'data' => array_replace_recursive([
                'key' => [
                    'remoteJid' => '176763825049745@lid',
                    'remoteJidAlt' => '212675245752@s.whatsapp.net',
                    'fromMe' => false,
                    'id' => 'MSG-'.uniqid(),
                ],
                'pushName' => 'Visiteur Test',
                'message' => [
                    'conversation' => 'Bonjour ! Puis-je en savoir plus à ce sujet ?',
                ],
                'messageType' => 'conversation',
            ], $dataOverrides),
        ];
    }

    public function test_webhook_rejects_missing_or_invalid_secret(): void
    {
        Http::fake();

        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload())
            ->assertStatus(403);

        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload(), [
            'X-Webhook-Secret' => 'wrong-secret',
        ])->assertStatus(403);

        Http::assertNothingSent();
    }

    public function test_extracts_reference_from_facebook_external_ad_reply_and_resolves_lid_recipient(): void
    {
        Http::fake(['*/message/sendText/*' => Http::response(['status' => 'PENDING'])]);

        $seller = $this->createSellerWithProfile('librairie-atlas', 'Salé', '0612345678');
        $listing = $this->createListing($seller);

        $payload = $this->evolutionWebhookPayload([
            'key' => [
                'remoteJid' => '176763825049745@lid',
                'remoteJidAlt' => '212675245752@s.whatsapp.net',
                'fromMe' => false,
                'id' => 'FB-MSG-001',
            ],
            'message' => [
                'conversation' => 'Bonjour ! Puis-je en savoir plus à ce sujet ?',
            ],
            'contextInfo' => [
                'externalAdReply' => [
                    'title' => 'LivreZone',
                    'body' => "⭐ r-{$listing->id}-Bon PLAN MANGAS : COLLECTION COMPLÈTE AKIRA\n🔥 900 Dh (au lieu de 1000 Dh) • OCCASION à Sale",
                    'sourceApp' => 'facebook',
                    'sourceUrl' => 'https://fb.me/bWu0dmkYx',
                ],
            ],
        ]);

        $this->postJson('/api/whatsapp/webhook', $payload, [
            'X-Webhook-Secret' => 'test-webhook-secret',
        ])->assertOk()->assertJsonPath('result.listing_id', $listing->id);

        $expectedUrl = "https://livrezone.com/librairie-atlas/{$listing->id}-9782723499999-collection-complete-akira";

        Http::assertSent(function ($request) use ($expectedUrl) {
            $text = (string) $request['text'];

            return str_contains($request->url(), '/message/sendText/livrezone')
                && $request['number'] === '212675245752'
                && str_contains($text, 'Collection Complète Akira')
                && str_contains($text, '900 MAD')
                && str_contains($text, 'librairie-atlas')
                && str_contains($text, 'Salé')
                && str_contains($text, '0612345678')
                && str_contains($text, $expectedUrl);
        });
    }

    public function test_extracts_case_insensitive_reference_from_direct_text_without_confusing_other_numbers(): void
    {
        Http::fake(['*/message/sendText/*' => Http::response(['status' => 'PENDING'])]);

        $seller = $this->createSellerWithProfile('librairie-casa', 'Casablanca', '0600000001');
        $listing = $this->createListing($seller, [
            'title' => 'One Piece Tome 1',
            'isbn_13' => null,
            'price' => 60,
            'discount_price' => null,
        ]);

        $payload = $this->evolutionWebhookPayload([
            'key' => [
                'remoteJid' => '33612345678@s.whatsapp.net',
                'remoteJidAlt' => null,
                'fromMe' => false,
                'id' => 'DIRECT-MSG-002',
            ],
            'message' => [
                'extendedTextMessage' => [
                    'text' => "Salam, volume 1 à 6 pour 900 dh ? Ref R-{$listing->id}",
                ],
            ],
        ]);

        $this->postJson('/api/whatsapp/webhook', $payload, [
            'X-Webhook-Secret' => 'test-webhook-secret',
        ])->assertOk()->assertJsonPath('result.listing_id', $listing->id);

        Http::assertSent(function ($request) use ($listing) {
            return $request['number'] === '33612345678'
                && str_contains((string) $request['text'], "https://livrezone.com/librairie-casa/{$listing->id}-livre-one-piece-tome-1")
                && str_contains((string) $request['text'], '60 MAD');
        });
    }

    public function test_nonexistent_reference_is_silently_ignored(): void
    {
        Http::fake();

        $payload = $this->evolutionWebhookPayload([
            'message' => ['conversation' => 'Info sur r-999999'],
        ]);

        $this->postJson('/api/whatsapp/webhook', $payload, [
            'X-Webhook-Secret' => 'test-webhook-secret',
        ])->assertOk()
            ->assertJsonPath('result.status', 'ignored')
            ->assertJsonPath('result.reason', 'not_found');

        Http::assertNothingSent();
    }

    public function test_deleted_or_inactive_listing_returns_unavailable_message(): void
    {
        Http::fake(['*/message/sendText/*' => Http::response(['status' => 'PENDING'])]);

        $seller = $this->createSellerWithProfile();
        $hidden = $this->createListing($seller, ['status' => 'hidden']);
        $deleted = $this->createListing($seller, ['deleted_at' => now()]);

        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload([
            'message' => ['conversation' => "r-{$hidden->id}"],
        ]), ['X-Webhook-Secret' => 'test-webhook-secret'])->assertOk();

        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload([
            'key' => ['remoteJidAlt' => '212675245753@s.whatsapp.net'],
            'message' => ['conversation' => "r-{$deleted->id}"],
        ]), ['X-Webhook-Secret' => 'test-webhook-secret'])->assertOk();

        Http::assertSentCount(2);
        Http::assertSent(function ($request) {
            $text = (string) $request['text'];

            return str_contains($text, 'plus disponible')
                || str_contains($text, 'plus active')
                || str_contains($text, 'plus en ligne');
        });
    }

    public function test_sold_listing_proposes_similar_available_listings(): void
    {
        Http::fake(['*/message/sendText/*' => Http::response(['status' => 'PENDING'])]);

        $seller = $this->createSellerWithProfile();
        $sold = $this->createListing($seller, [
            'title' => 'Dune Tome 1',
            'isbn_13' => '9782266320542',
            'status' => 'sold',
        ]);
        $similar = $this->createListing($seller, [
            'title' => 'Dune Tome 1 Edition Collector',
            'isbn_13' => '9782266320542',
            'price' => 150,
            'discount_price' => null,
            'status' => 'published',
            'quantity' => 2,
        ]);

        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload([
            'message' => ['conversation' => "r-{$sold->id}"],
        ]), ['X-Webhook-Secret' => 'test-webhook-secret'])
            ->assertOk()
            ->assertJsonPath('result.reason', 'sold_or_unavailable');

        Http::assertSent(function ($request) use ($similar) {
            $text = (string) $request['text'];

            return (str_contains($text, 'vendue') || str_contains($text, 'vendu') || str_contains($text, 'plus disponible'))
                && str_contains($text, 'Dune Tome 1 Edition Collector')
                && str_contains($text, "/{$similar->id}-");
        });
    }

    public function test_message_without_reference_is_silently_ignored(): void
    {
        Http::fake();

        $payload = $this->evolutionWebhookPayload([
            'message' => ['conversation' => 'Bonjour ! Puis-je en savoir plus à ce sujet ?'],
            'contextInfo' => [
                'externalAdReply' => [
                    'title' => 'LivreZone',
                    'body' => '⭐ Bon PLAN MANGAS : COLLECTION AKIRA (sans ref)',
                ],
            ],
        ]);

        $this->postJson('/api/whatsapp/webhook', $payload, [
            'X-Webhook-Secret' => 'test-webhook-secret',
        ])->assertOk()
            ->assertJsonPath('result.status', 'ignored')
            ->assertJsonPath('result.reason', 'no_reference');

        Http::assertNothingSent();
    }

    public function test_humanized_mode_sends_random_typing_delay_between_1500_and_3500_ms(): void
    {
        config(['services.whatsapp.humanize_delay' => true]);
        Http::fake(['*/message/sendText/*' => Http::response(['status' => 'PENDING'])]);

        $seller = $this->createSellerWithProfile();
        $listing = $this->createListing($seller);

        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload([
            'message' => ['conversation' => "r-{$listing->id}"],
        ]), ['X-Webhook-Secret' => 'test-webhook-secret'])->assertOk();

        Http::assertSent(function ($request) {
            $delay = $request['delay'] ?? null;

            return is_int($delay) && $delay >= 1500 && $delay <= 3500;
        });
    }

    public function test_repeated_responses_for_same_listing_vary_text(): void
    {
        $seller = $this->createSellerWithProfile();
        $listing = $this->createListing($seller);
        $bot = app(WhatsAppBotService::class);

        $variants = [];
        for ($i = 0; $i < 25; $i++) {
            $variants[] = $bot->resolveListingResponse($listing->id)['message'];
        }

        $this->assertGreaterThan(1, count(array_unique($variants)));
    }

    public function test_duplicate_message_id_is_ignored_and_from_me_or_groups_are_ignored(): void
    {
        Http::fake(['*/message/sendText/*' => Http::response(['status' => 'PENDING'])]);

        $seller = $this->createSellerWithProfile();
        $listing = $this->createListing($seller);

        // Doublon
        $payload = $this->evolutionWebhookPayload([
            'key' => ['id' => 'DUP-ID-123'],
            'message' => ['conversation' => "r-{$listing->id}"],
        ]);

        $this->postJson('/api/whatsapp/webhook', $payload, ['X-Webhook-Secret' => 'test-webhook-secret'])->assertOk();
        $this->postJson('/api/whatsapp/webhook', $payload, ['X-Webhook-Secret' => 'test-webhook-secret'])
            ->assertOk()
            ->assertJsonPath('result.reason', 'duplicate');

        // fromMe = true
        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload([
            'key' => ['fromMe' => true, 'id' => 'SELF-1'],
            'message' => ['conversation' => "r-{$listing->id}"],
        ]), ['X-Webhook-Secret' => 'test-webhook-secret'])
            ->assertOk()
            ->assertJsonPath('result.reason', 'from_me');

        // Groupe @g.us
        $this->postJson('/api/whatsapp/webhook', $this->evolutionWebhookPayload([
            'key' => ['remoteJid' => '123456@g.us', 'remoteJidAlt' => null, 'id' => 'GRP-1'],
            'message' => ['conversation' => "r-{$listing->id}"],
        ]), ['X-Webhook-Secret' => 'test-webhook-secret'])
            ->assertOk()
            ->assertJsonPath('result.reason', 'ignored_jid');

        Http::assertSentCount(1);
    }
}
