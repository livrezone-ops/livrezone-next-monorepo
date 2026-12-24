<?php

namespace Tests\Feature;

use App\Models\Book;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CatalogueRateLimitTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'scout.driver' => 'null',
            'livrezone.anti_scraping.enabled' => true,
            'livrezone.anti_scraping.max_requests_per_minute' => 10,
        ]);
    }

    private function createBook(): Book
    {
        return Book::create([
            'isbn_13' => '9781234567897',
            'title' => 'Livre test',
        ]);
    }

    public function test_anonymous_public_ip_is_rate_limited_after_catalogue_quota(): void
    {
        $book = $this->createBook();
        $server = ['REMOTE_ADDR' => '41.143.233.148'];

        for ($i = 0; $i < 10; $i++) {
            $this->withServerVariables($server)
                ->getJson("/api/books/{$book->id}")
                ->assertOk();
        }

        $this->withServerVariables($server)
            ->getJson("/api/books/{$book->id}")
            ->assertStatus(429);
    }

    public function test_autocomplete_uses_separate_quota_and_preserves_catalogue_budget(): void
    {
        $book = $this->createBook();
        $server = ['REMOTE_ADDR' => '41.143.233.149'];

        for ($i = 0; $i < 12; $i++) {
            $this->withServerVariables($server)
                ->getJson('/api/books/autocomplete?q=978')
                ->assertOk();
        }

        $this->withServerVariables($server)
            ->getJson("/api/books/{$book->id}")
            ->assertOk();
    }

    public function test_authenticated_user_bypasses_anonymous_ten_per_minute_limit(): void
    {
        $book = $this->createBook();
        $user = User::factory()->create();
        $server = ['REMOTE_ADDR' => '41.143.233.150'];

        Sanctum::actingAs($user);

        for ($i = 0; $i < 15; $i++) {
            $this->withServerVariables($server)
                ->getJson("/api/books/{$book->id}")
                ->assertOk();
        }
    }

    public function test_books_search_endpoint_is_not_shadowed_by_show_route(): void
    {
        $book = $this->createBook();

        $this->getJson('/api/books/search?isbn=978-1234567897')
            ->assertOk()
            ->assertJsonPath('book.id', $book->id);

        $this->getJson('/api/books/search')
            ->assertStatus(400);
    }
}
