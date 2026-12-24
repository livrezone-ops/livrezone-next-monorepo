<?php

namespace Tests\Unit;

use App\Models\City;
use App\Models\Listing;
use App\Models\Payment;
use App\Models\Profile;
use App\Models\User;
use App\Services\SubscriptionService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class SubscriptionServiceTest extends TestCase
{
    use RefreshDatabase;

    private function makeProfile(User $user, string $type): Profile
    {
        $city = City::query()->firstOrCreate(['name' => 'Ville de test']);

        return Profile::withoutSyncingToSearch(function () use ($user, $type, $city) {
            return Profile::create([
                'user_id' => $user->id,
                'subscription_type' => $type,
                'city_id' => $city->id,
            ]);
        });
    }

    public function test_default_configuration_values(): void
    {
        $service = new SubscriptionService;

        $this->assertSame(25, $service->getMaxFreeListings());
        $this->assertSame(30.0, $service->getProPrice());
        $this->assertSame(50.0, $service->getPremiumPrice());
        $this->assertSame(3, $service->getNotificationDelayHours());
        $this->assertFalse($service->isPromoProFree());
    }

    public function test_promo_pro_free_makes_free_behave_as_pro(): void
    {
        $originalServer = $_SERVER['PROMO_PRO_FREE'] ?? null;
        $originalEnv = $_ENV['PROMO_PRO_FREE'] ?? null;
        putenv('PROMO_PRO_FREE=true');
        $_SERVER['PROMO_PRO_FREE'] = 'true';
        $_ENV['PROMO_PRO_FREE'] = 'true';

        try {
            $service = new SubscriptionService;
            $freeProfile = $this->makeProfile(User::factory()->create(), 'free');

            $this->assertTrue($service->isPromoProFree());
            $this->assertSame('pro', $service->getEffectiveSubscription($freeProfile));
            $this->assertTrue($service->canViewDemandes($freeProfile));
            $this->assertTrue($service->canReceiveNotifications($freeProfile));
        } finally {
            putenv('PROMO_PRO_FREE=false');
            if ($originalServer === null) {
                unset($_SERVER['PROMO_PRO_FREE']);
            } else {
                $_SERVER['PROMO_PRO_FREE'] = $originalServer;
            }
            if ($originalEnv === null) {
                unset($_ENV['PROMO_PRO_FREE']);
            } else {
                $_ENV['PROMO_PRO_FREE'] = $originalEnv;
            }
        }
    }

    public function test_can_view_demandes_per_subscription(): void
    {
        $service = new SubscriptionService;

        $free = $this->makeProfile(User::factory()->create(), 'free');
        $pro = $this->makeProfile(User::factory()->create(), 'pro');
        $premium = $this->makeProfile(User::factory()->create(), 'premium');

        $this->assertFalse($service->canViewDemandes($free));
        $this->assertTrue($service->canViewDemandes($pro));
        $this->assertTrue($service->canViewDemandes($premium));
    }

    public function test_can_receive_notifications_per_subscription(): void
    {
        $service = new SubscriptionService;

        $free = $this->makeProfile(User::factory()->create(), 'free');
        $pro = $this->makeProfile(User::factory()->create(), 'pro');
        $premium = $this->makeProfile(User::factory()->create(), 'premium');

        $this->assertFalse($service->canReceiveNotifications($free));
        $this->assertTrue($service->canReceiveNotifications($pro));
        $this->assertTrue($service->canReceiveNotifications($premium));
    }

    public function test_allowed_notification_channels_per_subscription(): void
    {
        $service = new SubscriptionService;

        $pro = $this->makeProfile(User::factory()->create(), 'pro');
        $premium = $this->makeProfile(User::factory()->create(), 'premium');

        $this->assertSame(['database'], $service->allowedNotificationChannels($pro));
        $this->assertSame(
            ['mail', 'database', 'telegram'],
            $service->allowedNotificationChannels($premium)
        );
    }

    public function test_demandes_visibility_threshold(): void
    {
        $service = new SubscriptionService;

        $pro = $this->makeProfile(User::factory()->create(), 'pro');
        $premium = $this->makeProfile(User::factory()->create(), 'premium');

        $threshold = $service->getDemandesVisibilityThreshold($pro);
        $this->assertInstanceOf(Carbon::class, $threshold);
        // Comparaison à ±2 s : deux appels à now() ne tombent jamais sur la même microseconde.
        $this->assertEqualsWithDelta(
            now()->subHours($service->getNotificationDelayHours())->timestamp,
            $threshold->timestamp,
            2
        );

        $this->assertNull($service->getDemandesVisibilityThreshold($premium));
    }

    public function test_get_effective_subscription_without_promo(): void
    {
        $service = new SubscriptionService;

        $free = $this->makeProfile(User::factory()->create(), 'free');
        $pro = $this->makeProfile(User::factory()->create(), 'pro');
        $premium = $this->makeProfile(User::factory()->create(), 'premium');

        $this->assertSame('free', $service->getEffectiveSubscription($free));
        $this->assertSame('pro', $service->getEffectiveSubscription($pro));
        $this->assertSame('premium', $service->getEffectiveSubscription($premium));
    }

    public function test_change_subscription_updates_type(): void
    {
        $service = new SubscriptionService;
        $user = User::factory()->create();
        $profile = $this->makeProfile($user, 'free');

        $updated = $service->changeSubscription($user, 'pro');
        $this->assertSame('pro', $updated->subscription_type);

        $updated = $service->changeSubscription($user, 'premium');
        $this->assertSame('premium', $updated->subscription_type);

        // Downgrade vers free : aucune annonce à purger, ne doit pas erreur.
        $updated = $service->changeSubscription($user, 'free');
        $this->assertSame('free', $updated->subscription_type);
    }

    public function test_has_reached_listing_limit_respects_unlimited_for_premium(): void
    {
        $service = new SubscriptionService;
        $premium = $this->makeProfile(User::factory()->create(), 'premium');

        $this->assertFalse($service->hasReachedListingLimit($premium));
    }

    public function test_deactivate_excess_free_listings_soft_deactivates_surplus(): void
    {
        $service = new SubscriptionService;
        $user = User::factory()->create();
        $profile = $this->makeProfile($user, 'free');

        $deactivated = Listing::withoutSyncingToSearch(function () use ($user, $profile, $service) {
            for ($i = 0; $i < 26; $i++) {
                Listing::create([
                    'user_id' => $user->id,
                    'title' => "Livre {$i}",
                    'book_condition' => 'occas',
                    'price' => 10,
                    'status' => 'published',
                ]);
            }

            // 26 annonces actives dépassent MAX_FREE_LISTINGS (25) -> limite atteinte.
            $this->assertTrue($service->hasReachedListingLimit($profile));

            return $service->deactivateExcessFreeListings($profile);
        });

        // Le service désactive le surplus via le statut 'hidden' (soft).
        $this->assertSame(1, $deactivated);
        $this->assertDatabaseCount('listings', 26);
        $this->assertSame(
            1,
            Listing::where('user_id', $user->id)->where('status', 'hidden')->count()
        );
        $this->assertSame(
            25,
            Listing::where('user_id', $user->id)->where('status', 'published')->count()
        );
    }

    public function test_deactivate_excess_free_listings_unlimited_when_zero(): void
    {
        $service = new SubscriptionService;
        $user = User::factory()->create();
        $profile = $this->makeProfile($user, 'free');

        $result = Listing::withoutSyncingToSearch(function () use ($user, $profile, $service) {
            for ($i = 0; $i < 3; $i++) {
                Listing::create([
                    'user_id' => $user->id,
                    'title' => "Livre {$i}",
                    'book_condition' => 'occas',
                    'price' => 10,
                    'status' => 'published',
                ]);
            }

            return $service->deactivateExcessFreeListings($profile);
        });

        // MAX_FREE_LISTINGS vaut 25 par défaut : 3 annonces ne sont pas purgées.
        $this->assertSame(0, $result);
        $this->assertSame(
            3,
            Listing::where('user_id', $user->id)->where('status', 'published')->count()
        );
    }

    public function test_admin_user_has_premium_privileges_regardless_of_profile_type(): void
    {
        $service = new SubscriptionService;

        $adminFree = User::factory()->create(['is_admin' => true]);
        $freeProfile = $this->makeProfile($adminFree, 'free');

        $adminPro = User::factory()->create(['is_admin' => true]);
        $proProfile = $this->makeProfile($adminPro, 'pro');

        $adminWithoutProfile = User::factory()->create(['is_admin' => true]);

        $this->assertSame('premium', $service->getEffectiveSubscription($freeProfile, $adminFree));
        $this->assertSame('premium', $service->getEffectiveSubscription($freeProfile));
        $this->assertTrue($service->canViewDemandes($freeProfile, $adminFree));
        $this->assertTrue($service->canReceiveNotifications($freeProfile, $adminFree));
        $this->assertNull($service->getDemandesVisibilityThreshold($freeProfile, $adminFree));
        $this->assertSame(
            ['mail', 'database', 'telegram'],
            $service->allowedNotificationChannels($freeProfile, $adminFree)
        );
        $this->assertFalse($service->hasReachedListingLimit($freeProfile, $adminFree));

        $this->assertSame('premium', $service->getEffectiveSubscription($proProfile, $adminPro));
        $this->assertNull($service->getDemandesVisibilityThreshold($proProfile, $adminPro));

        $this->assertSame('premium', $service->getEffectiveSubscription(null, $adminWithoutProfile));
        $this->assertTrue($service->canViewDemandes(null, $adminWithoutProfile));
        $this->assertNull($service->getDemandesVisibilityThreshold(null, $adminWithoutProfile));
    }

    public function test_process_expirations_keeps_manual_pro_profile_without_payment(): void
    {
        $service = new SubscriptionService;
        $user = User::factory()->create();
        $profile = $this->makeProfile($user, 'pro');

        Listing::withoutSyncingToSearch(function () use ($user, $service) {
            for ($i = 0; $i < 27; $i++) {
                Listing::create([
                    'user_id' => $user->id,
                    'title' => "Livre {$i}",
                    'book_condition' => 'occas',
                    'price' => 10,
                    'status' => 'published',
                ]);
            }

            $service->processExpirations();
        });

        $this->assertSame('pro', $profile->fresh()->subscription_type);
        $this->assertSame(
            27,
            Listing::where('user_id', $user->id)->where('status', 'published')->count()
        );
        $this->assertSame(
            0,
            Listing::where('user_id', $user->id)->where('status', 'hidden')->count()
        );
    }

    public function test_process_expirations_downgrades_expired_payment_with_grace_period(): void
    {
        Log::spy();

        $service = new SubscriptionService;
        $user = User::factory()->create();
        $profile = $this->makeProfile($user, 'pro');

        Payment::create([
            'user_id' => $user->id,
            'amount' => 30,
            'payment_method' => 'virement',
            'subscription_type' => 'pro',
            'status' => 'paid',
            'paid_at' => now()->subDays(32),
            'expires_at' => now()->subDays(2),
        ]);

        Listing::withoutSyncingToSearch(function () use ($user, $service) {
            for ($i = 0; $i < 27; $i++) {
                Listing::create([
                    'user_id' => $user->id,
                    'title' => "Livre {$i}",
                    'book_condition' => 'occas',
                    'price' => 10,
                    'status' => 'published',
                ]);
            }

            $service->processExpirations();
        });

        $this->assertSame('free', $profile->fresh()->subscription_type);
        // Encore dans la période de grâce de 15 jours : aucune annonce masquée.
        $this->assertSame(
            27,
            Listing::where('user_id', $user->id)->where('status', 'published')->count()
        );
        $this->assertSame(
            0,
            Listing::where('user_id', $user->id)->where('status', 'hidden')->count()
        );

        Log::shouldHaveReceived('info')
            ->once()
            ->withArgs(fn ($message, $context) => $message === 'Abonnement expiré : compte rétrogradé vers Free.' && $context['user_id'] === $user->id);
    }

    public function test_process_expirations_hides_excess_after_grace_period_and_logs(): void
    {
        Log::spy();

        $service = new SubscriptionService;
        $user = User::factory()->create();
        $profile = $this->makeProfile($user, 'free');

        Payment::create([
            'user_id' => $user->id,
            'amount' => 30,
            'payment_method' => 'virement',
            'subscription_type' => 'pro',
            'status' => 'paid',
            'paid_at' => now()->subDays(50),
            'expires_at' => now()->subDays(20),
        ]);

        Listing::withoutSyncingToSearch(function () use ($user, $service) {
            for ($i = 0; $i < 27; $i++) {
                Listing::create([
                    'user_id' => $user->id,
                    'title' => "Livre {$i}",
                    'book_condition' => 'occas',
                    'price' => 10,
                    'status' => 'published',
                ]);
            }

            $service->processExpirations();
        });

        $this->assertSame(
            25,
            Listing::where('user_id', $user->id)->where('status', 'published')->count()
        );
        $this->assertSame(
            2,
            Listing::where('user_id', $user->id)->where('status', 'hidden')->count()
        );

        Log::shouldHaveReceived('info')
            ->once()
            ->withArgs(fn ($message, $context) => $message === 'Annonces excédentaires masquées (limite Free).'
                && $context['user_id'] === $user->id
                && $context['deactivated_count'] === 2);
    }
}
