<?php

namespace App\Services;

use App\Models\Listing;
use App\Models\Payment;
use App\Models\Profile;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class AdminDashboardService
{
    // Un utilisateur est considéré « connecté » si sa dernière activité
    // de session remonte à moins de cette durée (en secondes).
    protected const ONLINE_WINDOW_SECONDS = 300; // 5 minutes

    public function getUsersList(array $data): array
    {
        Validator::make($data, [
            'search' => 'nullable|string|max:100',
            'status' => ['nullable', Rule::in(['all', 'active', 'inactive'])],
            'connection' => ['nullable', Rule::in(['all', 'online', 'offline'])],
            'type' => ['nullable', Rule::in(['all', 'free', 'pro', 'premium'])],
            'sort_by' => ['nullable', Rule::in(['created_at', 'name', 'email', 'last_activity', 'subscription_type', 'listings_count'])],
            'sort_dir' => ['nullable', Rule::in(['asc', 'desc'])],
            'limit' => 'nullable|integer',
        ])->validate();

        $status = $data['status'] ?? 'all';
        $connection = $data['connection'] ?? 'all';
        $type = $data['type'] ?? 'all';

        $query = User::query()->with('profile.city')->withCount('listings');

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        // Filtre par type de compte (abonnement du profil)
        if ($type !== 'all') {
            $query->whereHas('profile', function ($q) use ($type) {
                $q->where('subscription_type', $type);
            });
        }

        // Filtre connexion (en ligne / hors ligne) basé sur la dernière activité
        // (heartbeat), repli sur last_login_at. Même fenêtre que le compteur en ligne.
        $activityWindow = now()->subSeconds(static::ONLINE_WINDOW_SECONDS);
        if ($connection === 'online') {
            $query->whereRaw('COALESCE(last_activity_at, last_login_at) >= ?', [$activityWindow]);
        } elseif ($connection === 'offline') {
            $query->whereRaw(
                'COALESCE(last_activity_at, last_login_at) IS NULL OR COALESCE(last_activity_at, last_login_at) < ?',
                [$activityWindow]
            );
        }

        if (! empty($data['search'])) {
            $search = trim((string) $data['search']);
            $meiliUserIds = [];
            try {
                $profileIds = Profile::search($search)->take(300)->keys()->all();
                if (! empty($profileIds)) {
                    $meiliUserIds = Profile::whereIn('id', $profileIds)->pluck('user_id')->map(fn ($id) => (int) $id)->all();
                }
            } catch (\Throwable $e) {
                Log::warning('AdminDashboardService Meilisearch indisponible : '.$e->getMessage());
            }

            $query->where(function ($q) use ($search, $meiliUserIds) {
                if (! empty($meiliUserIds)) {
                    $q->whereIn('users.id', $meiliUserIds);
                }
                $q->orWhere('users.name', 'like', "%{$search}%")
                    ->orWhere('users.email', 'like', "%{$search}%")
                    ->orWhereHas('profile', function ($pq) use ($search) {
                        $pq->where('nickname', 'like', "%{$search}%");
                    });
            });
        }

        $sortBy = $data['sort_by'] ?? 'created_at';
        $sortDir = ($data['sort_dir'] ?? 'desc') === 'asc' ? 'ASC' : 'DESC';

        if ($sortBy === 'last_activity') {
            $query->orderByRaw("COALESCE(last_activity_at, last_login_at) {$sortDir}");
        } elseif ($sortBy === 'subscription_type') {
            $query->orderByRaw(
                "(SELECT CASE p.subscription_type WHEN 'premium' THEN 3 WHEN 'pro' THEN 2 ELSE 1 END FROM profiles p WHERE p.user_id = users.id LIMIT 1) {$sortDir}"
            );
        } elseif ($sortBy === 'listings_count') {
            $query->orderBy('listings_count', strtolower($sortDir));
        } else {
            $query->orderBy($sortBy, strtolower($sortDir));
        }

        $limit = isset($data['limit']) ? (int) $data['limit'] : 20;
        $users = $query->paginate($limit);

        $userIds = $users->getCollection()->pluck('id')->all();

        // Dernier paiement validé par utilisateur (période d'abonnement) en une seule requête.
        $latestPayments = Payment::query()
            ->whereIn('user_id', $userIds)
            ->where('status', 'paid')
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->get()
            ->groupBy('user_id')
            ->map(fn ($rows) => $rows->first());

        $items = $users->getCollection()->map(function (User $user) use ($latestPayments) {
            /** @var Payment|null $pay */
            $pay = $latestPayments->get($user->id);

            return [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'is_admin' => $user->is_admin,
                'is_active' => $user->is_active,
                'profile' => $user->profile,
                'listings_count' => (int) ($user->listings_count ?? 0),
                'subscription_period' => $pay ? [
                    'subscription_type' => $pay->subscription_type,
                    'period' => $pay->period,
                    'paid_at' => $pay->paid_at?->toISOString(),
                    'expires_at' => $pay->expires_at?->toISOString(),
                ] : null,
                'last_login_at' => $user->last_login_at,
                'connection' => [
                    'online' => $user->isOnline(),
                    'last_activity' => ($user->last_activity_at ?? $user->last_login_at)?->timestamp,
                    'last_ip' => null,
                    'active_sessions' => 0,
                ],
                'created_at' => $user->created_at,
            ];
        });

        // Compteurs agrégés : une seule requête + cache court (30 s) car ces
        // scans full-table (COALESCE) sont coûteux et appelés à chaque filtre.
        $counts = Cache::remember('livrezone.admin.user_counts', 30, function () {
            return [
                'active' => User::where('is_active', true)->count(),
                'inactive' => User::where('is_active', false)->count(),
                'online' => User::whereRaw('COALESCE(last_activity_at, last_login_at) >= ?', [
                    now()->subSeconds(static::ONLINE_WINDOW_SECONDS),
                ])->count(),
            ];
        });

        return [
            'users' => $items->values()->all(),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'total' => $users->total(),
                'active_count' => $counts['active'],
                'inactive_count' => $counts['inactive'],
                'online_count' => $counts['online'],
            ],
        ];
    }

    /**
     * Fiche détaillée d'un utilisateur : mêmes champs que la liste plus les
     * informations de contact du profil (avatar, téléphone, WhatsApp) et
     * l'historique de ses paiements.
     */
    public function getUserDetail(User $user): array
    {
        $user->load(['profile.city']);

        $listingsCount = Listing::where('user_id', $user->id)->count();

        $payments = Payment::query()
            ->where('user_id', $user->id)
            ->orderByDesc('created_at')
            ->limit(50)
            ->get()
            ->map(fn (Payment $payment) => [
                'id' => $payment->id,
                'amount' => $payment->amount,
                'payment_method' => $payment->payment_method,
                'transaction_id' => $payment->transaction_id,
                'subscription_type' => $payment->subscription_type,
                'period' => $payment->period,
                'discount_code' => $payment->discount_code,
                'status' => $payment->status,
                'paid_at' => $payment->paid_at,
                'expires_at' => $payment->expires_at,
                'created_at' => $payment->created_at,
            ])
            ->values()
            ->all();

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'is_admin' => $user->is_admin,
            'is_active' => $user->is_active,
            'profile' => $user->profile,
            'listings_count' => (int) $listingsCount,
            'last_login_at' => $user->last_login_at,
            'connection' => [
                'online' => $user->isOnline(),
                'last_activity' => ($user->last_activity_at ?? $user->last_login_at)?->timestamp,
                'last_ip' => null,
                'active_sessions' => 0,
            ],
            'created_at' => $user->created_at,
            'payments' => $payments,
        ];
    }
}
