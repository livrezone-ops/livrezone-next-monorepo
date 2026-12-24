<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Listing;
use App\Models\User;
use App\Services\ListingQueryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ListingIntegerPriceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['scout.driver' => 'collection']);
    }

    private function createCategory(): Category
    {
        return Category::create([
            'code' => 'romans',
            'name_fr' => 'Romans',
            'slug' => 'romans',
            'is_active' => true,
        ]);
    }

    public function test_listing_creation_and_retrieval_return_integer_prices(): void
    {
        $seller = User::factory()->create();
        $category = $this->createCategory();

        $create = $this->actingAs($seller)
            ->postJson('/api/dashboard/listings', [
                'title' => 'Le lion',
                'book_condition' => 'occas',
                'price' => 101,
                'discount_price' => 50,
                'category_id' => $category->id,
            ])
            ->assertCreated();

        $this->assertSame(101, $create->json('listing.price'));
        $this->assertSame(50, $create->json('listing.discount_price'));

        $listing = Listing::findOrFail($create->json('listing.id'));
        $listing->update(['status' => 'published']);

        $show = $this->getJson("/api/listings/{$listing->id}")->assertOk();
        $this->assertSame(101, $show->json('data.price'));
        $this->assertSame(50, $show->json('data.discount_price'));
        $this->assertSame(50, $show->json('data.effective_price'));

        $edit = $this->actingAs($seller)
            ->getJson("/api/dashboard/listings/{$listing->id}")
            ->assertOk();
        $this->assertSame(101, $edit->json('listing.price'));
        $this->assertSame(50, $edit->json('listing.discount_price'));
    }

    public function test_decimal_prices_are_rejected_on_store_update_and_inline_edit(): void
    {
        $seller = User::factory()->create();
        $category = $this->createCategory();

        $this->actingAs($seller)
            ->postJson('/api/dashboard/listings', [
                'title' => 'Prix décimal interdit',
                'book_condition' => 'occas',
                'price' => 101.5,
                'category_id' => $category->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['price']);

        $this->actingAs($seller)
            ->postJson('/api/dashboard/listings', [
                'title' => 'Promo décimale interdite',
                'book_condition' => 'occas',
                'price' => 101,
                'discount_price' => 50.25,
                'category_id' => $category->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['discount_price']);

        $listing = Listing::create([
            'user_id' => $seller->id,
            'title' => 'Livre inline',
            'book_condition' => 'occas',
            'price' => 100,
            'category_id' => $category->id,
            'status' => 'published',
        ]);

        $this->actingAs($seller)
            ->postJson("/api/dashboard/listings/{$listing->id}/inline-edit", [
                'title' => 'Livre inline',
                'price' => 99.9,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['price']);

        $inlineOk = $this->actingAs($seller)
            ->postJson("/api/dashboard/listings/{$listing->id}/inline-edit", [
                'title' => 'Livre inline',
                'price' => 101,
                'discount_price' => 50,
            ])
            ->assertOk();

        $this->assertSame(101, $inlineOk->json('listing.price'));
        $this->assertSame(50, $inlineOk->json('listing.discount_price'));
    }

    public function test_bulk_discount_rounds_to_integer_and_stays_below_price(): void
    {
        $seller = User::factory()->create();
        $category = $this->createCategory();

        $l55 = Listing::create([
            'user_id' => $seller->id,
            'title' => 'Livre 55 DH',
            'book_condition' => 'occas',
            'price' => 55,
            'category_id' => $category->id,
            'status' => 'published',
        ]);
        $l10 = Listing::create([
            'user_id' => $seller->id,
            'title' => 'Livre 10 DH',
            'book_condition' => 'occas',
            'price' => 10,
            'category_id' => $category->id,
            'status' => 'published',
        ]);

        app(ListingQueryService::class)->applyDiscountForSeller($seller->id, [$l55->id, $l10->id], 5);

        $this->assertSame(52, $l55->fresh()->discount_price);
        $this->assertSame(9, $l10->fresh()->discount_price);
    }
}
