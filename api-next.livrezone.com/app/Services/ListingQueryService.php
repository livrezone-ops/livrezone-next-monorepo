<?php

namespace App\Services;

use App\Models\Listing;
use App\Models\Profile;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Log;

/**
 * Service centralisé de listing d'annonces (vendeur + admin).
 *
 * Règles de sécurité :
 * - Le périmètre vendeur est TOUJOURS forcé par le paramètre $userId (jamais par la requête).
 * - Les statuts modifiables par un vendeur sont strictement limités à SELLER_STATUSES ;
 *   la validation/modération (published, pending_admin...) reste réservée à l'admin.
 */
class ListingQueryService
{
    /** Statuts qu'un vendeur peut appliquer à SES annonces uniquement. */
    public const SELLER_STATUSES = ['sold', 'deleted', 'archived'];

    /** Actions administrateur autorisées. */
    public const ADMIN_ACTIONS = ['activate', 'deactivate', 'delete'];

    private const SORTABLE_COLUMNS = ['created_at', 'price', 'title'];

    /** Filtres admin -> statuts SQL. */
    private const ADMIN_FILTERS = [
        'online' => ['published', 'active'],
        'offline' => ['hidden', 'expired', 'sold'],
        'pending' => ['pending_admin'],
        'archived' => ['archived'],
        'deleted' => ['deleted'],
    ];

    /**
     * Liste paginée des annonces d'un vendeur (périmètre forcé).
     *
     * @return array{listings: LengthAwarePaginator, meta: array}
     */
    public function listForSeller(int $userId, array $filters): array
    {
        $filter = $filters['filter'] ?? 'online';

        $query = match ($filter) {
            'online' => Listing::getActiveListingsByUser($userId),
            'offline' => Listing::getDesactivatedListingsByUser($userId),
            default => Listing::getListingsByUser($userId),
        };

        $this->applySearch($query, $filters['search'] ?? null);
        $this->applySort($query, $filters);

        $listings = $query->with(['book', 'category'])->paginate($filters['limit'] ?? 8);

        return [
            'listings' => $listings->items(),
            'meta' => [
                'current_page' => $listings->currentPage(),
                'last_page' => $listings->lastPage(),
                'total' => $listings->total(),
                'active_count' => Listing::getActiveListingsByUser($userId)->count(),
                'sold_count' => Listing::where('user_id', $userId)->where('status', 'sold')->count(),
            ],
        ];
    }

    /**
     * Liste paginée globale des annonces (admin).
     *
     * @return array{listings: LengthAwarePaginator, meta: array}
     */
    public function listForAdmin(array $filters): array
    {
        $query = Listing::query()->with(['book', 'category', 'user.profile']);

        $statuses = self::ADMIN_FILTERS[$filters['filter'] ?? 'all'] ?? null;
        if ($statuses !== null) {
            $query->whereIn('status', $statuses);
        }

        $this->applyAdminSearch($query, $filters['search'] ?? null);
        $this->applySort($query, $filters);

        $listings = $query->paginate($filters['limit'] ?? 20);

        return [
            'listings' => $listings->items(),
            'meta' => [
                'current_page' => $listings->currentPage(),
                'last_page' => $listings->lastPage(),
                'total' => $listings->total(),
                'status_counts' => $this->statusCounts(),
            ],
        ];
    }

    /**
     * Changement de statut en masse pour LES ANNONCES D'UN VENDEUR UNIQUEMENT.
     * Les ids n'appartenant pas au vendeur sont silencieusement ignorés.
     */
    public function bulkUpdateForSeller(int $userId, array $ids, string $status): int
    {
        return Listing::whereIn('id', $ids)
            ->where('user_id', $userId)
            ->whereNotIn('status', [$status])
            ->update(['status' => $status]);
    }

    /**
     * Remise en pourcentage sur les annonces du vendeur.
     */
    public function applyDiscountForSeller(int $userId, array $ids, float $percentage): int
    {
        $listings = Listing::whereIn('id', $ids)
            ->where('user_id', $userId)
            ->get(['id', 'price']);

        foreach ($listings as $listing) {
            $price = (int) round((float) $listing->price);
            if ($price <= 0) {
                continue;
            }
            $discounted = (int) round($price * (1 - ($percentage / 100)));
            if ($discounted >= $price) {
                $discounted = $price - 1;
            }
            $listing->update([
                'discount_price' => max(0, $discounted),
            ]);
        }

        return $listings->count();
    }

    /** Compteurs de statuts globaux (une seule requête GROUP BY). */
    public function statusCounts(): array
    {
        $counts = Listing::query()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        return [
            'online' => (int) ($counts['published'] ?? 0) + (int) ($counts['active'] ?? 0),
            'offline' => (int) ($counts['hidden'] ?? 0) + (int) ($counts['expired'] ?? 0) + (int) ($counts['sold'] ?? 0),
            'pending' => (int) ($counts['pending_admin'] ?? 0),
            'archived' => (int) ($counts['archived'] ?? 0),
            'deleted' => (int) ($counts['deleted'] ?? 0),
        ];
    }

    private function applySearch($query, ?string $search): void
    {
        $term = trim((string) $search);
        if ($term === '') {
            return;
        }

        $ids = $this->meilisearchListingIds($term);
        $query->where(function ($q) use ($term, $ids) {
            if (! empty($ids)) {
                $q->whereIn('id', $ids);
            }
            $q->orWhere('title', 'like', "%{$term}%")
                ->orWhere('isbn_13', 'like', "%{$term}%");
        });
    }

    private function applyAdminSearch($query, ?string $search): void
    {
        $term = trim((string) $search);
        if ($term === '') {
            return;
        }

        $listingIds = $this->meilisearchListingIds($term);
        $profileUserIds = $this->meilisearchProfileUserIds($term);

        $query->where(function ($q) use ($term, $listingIds, $profileUserIds) {
            if (! empty($listingIds)) {
                $q->whereIn('listings.id', $listingIds);
            }
            if (! empty($profileUserIds)) {
                $q->orWhereIn('listings.user_id', $profileUserIds);
            }
            $q->orWhere('listings.title', 'like', "%{$term}%")
                ->orWhere('listings.isbn_13', 'like', "%{$term}%")
                ->orWhere('listings.author', 'like', "%{$term}%")
                ->orWhere('listings.publisher', 'like', "%{$term}%")
                ->orWhereHas('user.profile', function ($pq) use ($term) {
                    $pq->where('nickname', 'like', "%{$term}%");
                });
        });
    }

    /**
     * Recherche tolérante aux fautes de frappe via Meilisearch (repli silencieux SQL).
     *
     * @return int[]
     */
    private function meilisearchListingIds(string $term): array
    {
        try {
            return array_values(array_map('intval', Listing::search($term)->take(500)->keys()->all()));
        } catch (\Throwable $e) {
            Log::warning('ListingQueryService Meilisearch indisponible : '.$e->getMessage());

            return [];
        }
    }

    /**
     * @return int[]
     */
    private function meilisearchProfileUserIds(string $term): array
    {
        try {
            $profileIds = Profile::search($term)->take(200)->keys()->all();
            if (empty($profileIds)) {
                return [];
            }

            return Profile::whereIn('id', $profileIds)->pluck('user_id')->map(fn ($id) => (int) $id)->all();
        } catch (\Throwable $e) {
            Log::warning('ListingQueryService Profile Meilisearch indisponible : '.$e->getMessage());

            return [];
        }
    }

    private function applySort($query, array $filters): void
    {
        $sortBy = in_array($filters['sort_by'] ?? null, self::SORTABLE_COLUMNS, true)
            ? $filters['sort_by']
            : 'created_at';
        $sortDir = ($filters['sort_dir'] ?? 'desc') === 'asc' ? 'asc' : 'desc';

        $query->orderBy($sortBy, $sortDir);
    }
}
