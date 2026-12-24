<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Hash;
use Laravel\Socialite\Facades\Socialite;

/**
 * Authentification mobile par Bearer Token Sanctum :
 * totalement indépendante des cookies de session navigateur.
 */
class MobileAuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        $user = User::where('email', $validated['email'])->first();

        if (! $user || ! Hash::check($validated['password'], (string) $user->password)) {
            return response()->json([
                'success' => false,
                'message' => 'Identifiants invalides.',
            ], 401);
        }

        if (! $user->is_active) {
            return response()->json([
                'message' => 'Compte désactivé.',
            ], 403);
        }

        $user->update(['last_login_at' => now()]);
        $tokenName = trim((string) ($validated['device_name'] ?? 'livrezone-apk')) ?: 'livrezone-apk';
        $token = $user->createToken($tokenName)->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $user->fresh()->load('profile'),
        ]);
    }

    /**
     * Retourne l'URL Google OAuth avec un `state` chiffré marquant le flux mobile,
     * ce qui permet de réutiliser exactement la GOOGLE_REDIRECT_URI existante.
     */
    public function googleRedirect(Request $request): JsonResponse
    {
        $scheme = $request->query('app') === 'admin' ? 'livrezoneadmin' : 'livrezone';
        $state = Crypt::encrypt([
            'mobile' => true,
            'scheme' => $scheme,
            'expires_at' => now()->addMinutes(15)->timestamp,
        ]);

        $url = Socialite::driver('google')
            ->stateless()
            ->with([
                'prompt' => 'select_account',
                'state' => $state,
            ])
            ->redirect()
            ->getTargetUrl();

        return response()->json(['url' => $url]);
    }

    /**
     * Révoque uniquement le token mobile courant (aucun impact sur le navigateur PC).
     */
    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()?->currentAccessToken();
        if ($token) {
            $token->delete();
        }

        return response()->json(['message' => 'Déconnecté avec succès.']);
    }
}
