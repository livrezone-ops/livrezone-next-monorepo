<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\ForgotPasswordRequest;
use App\Http\Requests\Api\LoginRequest;
use App\Http\Requests\Api\RegisterRequest;
use App\Http\Requests\Api\ResendVerificationRequest;
use App\Http\Requests\Api\ResetPasswordRequest;
use App\Http\Requests\Api\UpdatePasswordRequest;
use App\Mail\ResetPasswordMail;
use App\Mail\VerifyEmailMail;
use App\Models\User;
use App\Services\Referral\ReferralRewardService;
use App\Services\Referral\ReferralTrackingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    /**
     * Inscription classique (email + mot de passe).
     * Envoie un email de confirmation signé ; pas de connexion auto.
     */
    public function register(RegisterRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $user = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => $validated['password'],
            'profile_completed' => false,
            'is_active' => true,
        ]);

        $this->ensureProfileExists($user);
        $this->sendVerificationEmail($user);

        // Parrainage : attribution via le cookie lz_ref (posé par /referral/track)
        // ou un ref_code explicite du front. Never throws : une erreur de
        // tracking ne doit jamais faire échouer une inscription.
        try {
            app(ReferralTrackingService::class)->attributeSignup($user, $request);
        } catch (\Throwable $e) {
            report($e);
        }

        return response()->json([
            'message' => 'Compte créé. Un email de confirmation vous a été envoyé.',
        ], 201);
    }

    /**
     * Connexion classique (email + mot de passe) via guard session (Sanctum SPA).
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $validated = $request->validated();

        // « Se souvenir de moi » : demandé explicitement (app Android admin).
        // Retiré des identifiants : le provider le prendrait pour une clause WHERE.
        $remember = (bool) ($validated['remember'] ?? false);
        unset($validated['remember']);

        if (! Auth::guard('web')->attempt($validated, $remember)) {
            return response()->json([
                'success' => false,
                'message' => 'Identifiants invalides.',
            ], 401);
        }

        $user = Auth::guard('web')->user();

        if (! $user->is_active) {
            Auth::guard('web')->logout();

            return response()->json([
                'message' => 'Compte désactivé.',
            ], 403);
        }

        $user->update(['last_login_at' => now()]);

        return response()->json([
            'message' => 'Connexion réussie.',
            'user' => $user->fresh()->load('profile'),
            'is_online' => $user->isOnline(),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['message' => 'Déconnecté avec succès.']);
    }

    /**
     * Renvoi de l'email de confirmation (ne révèle pas si le compte existe).
     */
    public function resendVerification(ResendVerificationRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $user = User::where('email', $validated['email'])->first();

        if ($user && $user->email_verified_at === null) {
            $this->sendVerificationEmail($user);
        }

        return response()->json([
            'message' => 'Si un compte existe, un email de confirmation a été envoyé.',
        ]);
    }

    /**
     * Lien signé depuis l'email : vérifie et redirige vers le frontend.
     */
    public function verifyEmail(Request $request, int $id, string $hash)
    {
        if (! $request->hasValidSignature()) {
            abort(403, 'Lien de vérification invalide ou expiré.');
        }

        $user = User::findOrFail($id);

        if (! hash_equals(sha1($user->email), $hash)) {
            abort(403, 'Lien de vérification invalide.');
        }

        if ($user->email_verified_at === null) {
            $user->forceFill(['email_verified_at' => now()])->save();

            // Parrainage : l'email vérifié est le SEUL déclencheur de récompense
            // (compteur parrain + évaluation des paliers). Never throws : la
            // vérification email ne doit jamais échouer à cause du parrainage.
            try {
                app(ReferralRewardService::class)->onSignupValidated($user);
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return redirect()->away(
            rtrim(config('app.frontend_url'), '/')
                .'/login?next=/profile/complete&verified=1'
        );
    }

    /**
     * Mot de passe oublié : génère un token et envoie le lien de reset.
     */
    public function forgotPassword(ForgotPasswordRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $user = User::where('email', $validated['email'])->first();

        if ($user) {
            $token = Password::getRepository()->create($user);
            $url = rtrim(config('app.frontend_url'), '/')
                .'/reset-password?token='.$token
                .'&email='.urlencode($user->email);

            Mail::to($user->email)->send(new ResetPasswordMail($url, $user->name));
        }

        return response()->json([
            'message' => 'Si un compte existe, un lien de réinitialisation a été envoyé.',
        ]);
    }

    /**
     * Réinitialisation effective du mot de passe.
     */
    public function resetPassword(ResetPasswordRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $status = Password::broker()->reset(
            [
                'email' => $validated['email'],
                'password' => $validated['password'],
                'password_confirmation' => $validated['password_confirmation'] ?? $validated['password'],
                'token' => $validated['token'],
            ],
            function (User $user, string $password) {
                $user->forceFill([
                    'password' => $password,
                    'remember_token' => Str::random(60),
                ])->save();
            }
        );

        if ($status === Password::PASSWORD_RESET) {
            return response()->json(['message' => 'Mot de passe réinitialisé avec succès.']);
        }

        // Message explicite par statut du broker : le lien générique
        // « Échec de la réinitialisation » ne permettait pas de distinguer un
        // lien expiré/déjà utilisé (cas typique : plusieurs emails de reset
        // demandés, seul le DERNIER lien est valable) d'un compte inconnu.
        $messages = [
            Password::INVALID_TOKEN => 'Ce lien de réinitialisation est invalide, expiré ou a déjà été utilisé. Faites une nouvelle demande pour recevoir un lien à jour.',
            Password::INVALID_USER => 'Aucun compte actif trouvé pour cette adresse email.',
            Password::INVALID_PASSWORD => 'Le mot de passe choisi ne respecte pas les règles de sécurité.',
        ];

        return response()->json([
            'message' => $messages[$status] ?? 'Échec de la réinitialisation.',
            'error' => __($status),
        ], 422);
    }

    /**
     * Mise à jour du mot de passe depuis le profil.
     */
    public function updatePassword(UpdatePasswordRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $request->user()->update([
            'password' => $validated['password'],
        ]);

        return response()->json(['message' => 'Mot de passe mis à jour avec succès.']);
    }

    protected function sendVerificationEmail(User $user): void
    {
        $url = URL::temporarySignedRoute(
            'verification.verify',
            now()->addHours(24),
            ['id' => $user->id, 'hash' => sha1($user->email)]
        );

        Mail::to($user->email)->send(new VerifyEmailMail($url, $user->name));
    }

    /**
     * Crée un profil par défaut (même logique que SocialAuthController).
     */
    protected function ensureProfileExists(User $user): void
    {
        if ($user->profile()->exists()) {
            return;
        }

        $cityId = DB::table('cities')->where('name', 'Autre')->value('id');

        if (! $cityId) {
            $cityId = DB::table('cities')->insertGetId([
                'name' => 'Autre',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        $user->profile()->create([
            'city_id' => $cityId,
            'profile_type' => 'passionné(e)',
            'subscription_type' => 'free',
            'delivery_option' => 'selon destination',
            'nickname' => $user->name,
            'logo' => $user->avatar,
        ]);
    }
}
