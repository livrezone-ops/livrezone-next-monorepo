<?php

namespace Tests\Feature;

use App\Jobs\ProcessBookOrderNotifications;
use App\Models\City;
use App\Models\Order;
use App\Models\Profile;
use App\Models\User;
use App\Notifications\BookOrderedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/**
 * Régressions sécurité du module admin "demandes" :
 * seul l'admin liste et modère les demandes globalement.
 */
class AdminOrderTest extends TestCase
{
    use RefreshDatabase;

    private function createOrder(User $user, string $status = 'pending_admin'): Order
    {
        return Order::withoutSyncingToSearch(fn () => Order::create([
            'user_id' => $user->id,
            'title' => 'Recherche : Les Misérables',
            'status' => $status,
        ]));
    }

    public function test_seller_cannot_access_admin_orders(): void
    {
        $seller = User::factory()->create();

        $this->actingAs($seller)
            ->getJson('/api/admin/orders')
            ->assertStatus(403);
    }

    public function test_admin_lists_all_orders_with_counts(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $alice = User::factory()->create();
        $bob = User::factory()->create();

        $this->createOrder($alice, 'pending_admin');
        $this->createOrder($bob, 'published');

        $response = $this->actingAs($admin)->getJson('/api/admin/orders');

        $response->assertOk();
        $this->assertSame(2, $response->json('meta.total'));
        $this->assertSame(1, $response->json('meta.status_counts.pending'));
        $this->assertCount(2, $response->json('orders'));
    }

    public function test_admin_can_publish_pending_order(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $alice = User::factory()->create();
        $order = $this->createOrder($alice, 'pending_admin');

        $this->actingAs($admin)
            ->postJson("/api/admin/orders/{$order->id}/status", ['action' => 'publish'])
            ->assertOk();

        $fresh = $order->fresh();
        $this->assertSame('published', $fresh->status);
        $this->assertNotNull($fresh->published_at);
    }

    public function test_admin_can_reject_and_fulfill(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $alice = User::factory()->create();
        $order = $this->createOrder($alice, 'published');

        $this->actingAs($admin)
            ->postJson("/api/admin/orders/{$order->id}/status", ['action' => 'fulfill'])
            ->assertOk();
        $this->assertSame('fulfilled', $order->fresh()->status);

        $this->actingAs($admin)
            ->postJson("/api/admin/orders/{$order->id}/status", ['action' => 'reject'])
            ->assertOk();
        $this->assertSame('rejected', $order->fresh()->status);
    }

    public function test_admin_sees_newly_published_orders_immediately_on_demandes(): void
    {
        // Force le repli SQL sur SQLite in-memory sans dépendre de Meilisearch.
        config([
            'scout.driver' => 'meilisearch',
            'scout.meilisearch.host' => 'http://127.0.0.1:1',
        ]);

        $city = City::query()->firstOrCreate(['name' => 'Casablanca']);

        $adminFree = User::factory()->create(['is_admin' => true]);
        Profile::withoutSyncingToSearch(fn () => Profile::create([
            'user_id' => $adminFree->id,
            'subscription_type' => 'free',
            'city_id' => $city->id,
        ]));

        $adminPro = User::factory()->create(['is_admin' => true]);
        Profile::withoutSyncingToSearch(fn () => Profile::create([
            'user_id' => $adminPro->id,
            'subscription_type' => 'pro',
            'city_id' => $city->id,
        ]));

        $regularPro = User::factory()->create(['is_admin' => false]);
        Profile::withoutSyncingToSearch(fn () => Profile::create([
            'user_id' => $regularPro->id,
            'subscription_type' => 'pro',
            'city_id' => $city->id,
        ]));

        $regularFree = User::factory()->create(['is_admin' => false]);
        Profile::withoutSyncingToSearch(fn () => Profile::create([
            'user_id' => $regularFree->id,
            'subscription_type' => 'free',
            'city_id' => $city->id,
        ]));

        $requester = User::factory()->create();
        $freshOrder = Order::withoutSyncingToSearch(fn () => Order::create([
            'user_id' => $requester->id,
            'title' => 'Commande toute récente',
            'status' => 'published',
            'published_at' => now(),
        ]));

        // L'admin (même avec profil free ou pro) voit la commande immédiatement.
        $this->actingAs($adminFree)
            ->getJson('/api/demandes')
            ->assertOk()
            ->assertJsonPath('can_view_demandes', true)
            ->assertJsonPath('data.0.id', $freshOrder->id);

        $this->actingAs($adminPro)
            ->getJson('/api/demandes')
            ->assertOk()
            ->assertJsonPath('can_view_demandes', true)
            ->assertJsonPath('data.0.id', $freshOrder->id);

        // Un compte Pro classique ne la voit pas encore (délai en cours).
        $this->actingAs($regularPro)
            ->getJson('/api/demandes')
            ->assertOk()
            ->assertJsonPath('can_view_demandes', true)
            ->assertJsonCount(0, 'data');

        // Un compte Free classique n'a pas accès aux demandes.
        $this->actingAs($regularFree)
            ->getJson('/api/demandes')
            ->assertOk()
            ->assertJsonPath('can_view_demandes', false)
            ->assertJsonCount(0, 'data');
    }

    public function test_admin_receives_order_notifications_immediately_without_pro_delay(): void
    {
        Notification::fake();

        $city = City::query()->firstOrCreate(['name' => 'Rabat']);

        $adminFree = User::factory()->create(['is_admin' => true]);
        Profile::withoutSyncingToSearch(fn () => Profile::create([
            'user_id' => $adminFree->id,
            'subscription_type' => 'free',
            'city_id' => $city->id,
        ]));

        $regularPro = User::factory()->create(['is_admin' => false]);
        Profile::withoutSyncingToSearch(fn () => Profile::create([
            'user_id' => $regularPro->id,
            'subscription_type' => 'pro',
            'city_id' => $city->id,
        ]));

        $requester = User::factory()->create();
        $order = Order::withoutSyncingToSearch(fn () => Order::create([
            'user_id' => $requester->id,
            'title' => 'Nouveau livre demandé',
            'status' => 'published',
            'published_at' => now(),
        ]));

        (new ProcessBookOrderNotifications($order))->handle();

        Notification::assertSentTo(
            $adminFree,
            BookOrderedNotification::class,
            fn (BookOrderedNotification $notification) => $notification->delay === null
        );

        Notification::assertSentTo(
            $regularPro,
            BookOrderedNotification::class,
            fn (BookOrderedNotification $notification) => $notification->delay !== null
        );
    }
}
