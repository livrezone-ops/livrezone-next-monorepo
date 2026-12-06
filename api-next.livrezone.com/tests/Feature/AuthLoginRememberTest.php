<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

/**
 * « Se souvenir de moi » sur POST /api/auth/login (jeton remember_me du guard
 * session). Optionnel : seul l'app Android d'administration l'envoie.
 */
class AuthLoginRememberTest extends TestCase
{
    use RefreshDatabase;

    private const EMAIL = 'admin-apk@livrezone.test';

    private const PASSWORD = 'mot-de-passe-test';

    /**
     * En-têtes d'une requête stateful (frontend SPA) : sans elles, Sanctum ne
     * traite pas la requête comme « stateful » et le guard session n'a pas de session.
     */
    private array $statefulHeaders;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('sanctum.stateful', ['livrezone.com']);

        $this->statefulHeaders = [
            'Origin' => 'https://livrezone.com',
            'Referer' => 'https://livrezone.com/',
        ];

        User::factory()->create([
            'email' => self::EMAIL,
            'password' => self::PASSWORD,
            'is_admin' => true,
        ]);
    }

    public function test_login_sans_remember_ne_pose_pas_de_jeton_durable(): void
    {
        $response = $this->postJson('/api/auth/login', $this->credentials(), $this->statefulHeaders);

        $response->assertOk()->assertJsonPath('user.email', self::EMAIL);

        $this->assertSame([], $this->recallerCookies());
    }

    public function test_login_avec_remember_pose_un_jeton_durable(): void
    {
        $response = $this->postJson('/api/auth/login', $this->credentials(true), $this->statefulHeaders);

        $response->assertOk()->assertJsonPath('user.email', self::EMAIL);

        $cookies = $this->recallerCookies();
        $this->assertCount(1, $cookies);

        // Cookie « remember » de Laravel : 400 jours (durée maximale conservée
        // par les navigateurs), non renouvelé automatiquement à l'usage.
        $expiresAt = reset($cookies)->getExpiresTime();

        $this->assertGreaterThan(now()->addDays(399)->getTimestamp(), $expiresAt);
        $this->assertLessThan(now()->addDays(401)->getTimestamp(), $expiresAt);
    }

    public function test_jeton_durable_reconnecte_apres_expiration_de_la_session(): void
    {
        $this->postJson('/api/auth/login', $this->credentials(true), $this->statefulHeaders)->assertOk();

        $cookies = $this->recallerCookies();
        $this->assertCount(1, $cookies);
        $recaller = reset($cookies);

        // Session expirée : plus rien en session, seul le cookie remember reste.
        // Les instances (guard, store de session) étant partagées entre les
        // requêtes d'un même test, on remet le compteur à zéro comme le ferait
        // un vrai processus PHP neuf.
        Auth::guard('web')->forgetUser();
        session()->flush();

        // Sans cookie : déconnecté.
        $this->withCredentials()->getJson('/api/user', $this->statefulHeaders)->assertUnauthorized();

        // Avec le seul cookie remember, renvoyé chiffré comme le ferait un
        // navigateur : l'utilisateur est reconnecté sans mot de passe.
        $this->withCredentials()
            ->withCookie($recaller->getName(), $recaller->getValue())
            ->getJson('/api/user', $this->statefulHeaders)
            ->assertOk()
            ->assertJsonPath('email', self::EMAIL);
    }

    public function test_login_avec_remember_et_identifiants_invalides_est_refuse(): void
    {
        $response = $this->postJson('/api/auth/login', [
            ...$this->credentials(true),
            'password' => 'mauvais-mot-de-passe',
        ], $this->statefulHeaders);

        $response->assertStatus(401)->assertJsonPath('success', false);

        $this->assertSame([], $this->recallerCookies());
    }

    public function test_remember_doit_etre_un_booleen(): void
    {
        $response = $this->postJson('/api/auth/login', [
            ...$this->credentials(),
            'remember' => 'oui',
        ], $this->statefulHeaders);

        $response->assertStatus(422)->assertJsonValidationErrors('remember');
    }

    private function credentials(bool $remember = false): array
    {
        return [
            'email' => self::EMAIL,
            'password' => self::PASSWORD,
            ...($remember ? ['remember' => true] : []),
        ];
    }

    /**
     * Cookies « remember_web_* » mis en file pour la réponse courante.
     */
    private function recallerCookies(): array
    {
        return array_values(array_filter(
            $this->app['cookie']->getQueuedCookies(),
            fn ($cookie) => str_starts_with($cookie->getName(), 'remember_web_'),
        ));
    }
}
