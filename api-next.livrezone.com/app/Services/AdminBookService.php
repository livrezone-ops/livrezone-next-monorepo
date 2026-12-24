<?php

namespace App\Services;

use App\Models\Book;
use App\Models\Category;
use App\Models\Level;
use App\Models\Listing;
use App\Models\Subject;
use App\Support\Isbn;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Opérations métier admin sur le catalogue `books` : recherche, lecture complète,
 * création, mise à jour et rattachement des annonces manuelles par ISBN.
 */
class AdminBookService
{
    public function __construct(
        protected BookCoverService $coverService
    ) {}

    /**
     * Recherche rapide pour l'admin sans scan complet sur 700k lignes :
     * - ID numérique exact (< 10 chiffres)
     * - ISBN-10 / ISBN-13 indexé
     * - Meilisearch (Scout) pour texte libre
     * - Liste récente filtrable (sans couverture / sans catégorie)
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function search(array $filters): array
    {
        $q = trim((string) ($filters['q'] ?? ''));
        $filter = (string) ($filters['filter'] ?? 'all');
        $limit = max(1, min(40, (int) ($filters['limit'] ?? 15)));

        if ($q !== '') {
            $cleanIsbn = $this->normalizeIsbnTo13($q);

            if (ctype_digit($q) && strlen($q) < 10) {
                $book = Book::with(['language', 'defaultCategory.parent', 'defaultLevel', 'defaultSubject'])
                    ->withCount('listings')
                    ->find((int) $q);
                if ($book) {
                    return [
                        'data' => [$this->serializeSummary($book)],
                        'total' => 1,
                    ];
                }
            }

            if ($cleanIsbn !== null) {
                $book = Book::with(['language', 'defaultCategory.parent', 'defaultLevel', 'defaultSubject'])
                    ->withCount('listings')
                    ->where('isbn_13', $cleanIsbn)
                    ->first();
                if ($book) {
                    return [
                        'data' => [$this->serializeSummary($book)],
                        'total' => 1,
                    ];
                }
            }

            $resolvedIsbn = Isbn::resolveSearchQuery($q);
            $meiliQuery = $resolvedIsbn['mode'] === 'text' ? $q : $resolvedIsbn['value'];

            try {
                $ids = Book::search($meiliQuery)->take($limit)->keys()->all();
                if ($ids === []) {
                    return ['data' => [], 'total' => 0];
                }

                $booksById = Book::with(['language', 'defaultCategory.parent', 'defaultLevel', 'defaultSubject'])
                    ->withCount('listings')
                    ->whereIn('id', $ids)
                    ->get()
                    ->keyBy('id');

                $ordered = collect($ids)
                    ->map(fn ($id) => $booksById->get($id))
                    ->filter()
                    ->map(fn (Book $b) => $this->serializeSummary($b))
                    ->values()
                    ->all();

                return ['data' => $ordered, 'total' => count($ordered)];
            } catch (\Throwable) {
                // Repli sûr sur prefix/exact sans scan %...%
                $books = Book::with(['language', 'defaultCategory.parent', 'defaultLevel', 'defaultSubject'])
                    ->withCount('listings')
                    ->where('normalized_title', 'like', $this->normalizeTitle($q).'%')
                    ->limit($limit)
                    ->get();

                return [
                    'data' => $books->map(fn (Book $b) => $this->serializeSummary($b))->values()->all(),
                    'total' => $books->count(),
                ];
            }
        }

        $query = Book::with(['language', 'defaultCategory.parent', 'defaultLevel', 'defaultSubject'])
            ->withCount('listings')
            ->orderByDesc('id');

        if ($filter === 'missing_cover') {
            $query->where(fn ($sub) => $sub->whereNull('cover_path')->orWhere('cover_path', ''));
        } elseif ($filter === 'missing_category') {
            $query->whereNull('default_category_id');
        } elseif ($filter === 'recent_verified') {
            $query->whereNotNull('last_verified_at')->orderByDesc('last_verified_at');
        }

        $books = $query->limit($limit)->get();

        return [
            'data' => $books->map(fn (Book $b) => $this->serializeSummary($b))->values()->all(),
            'total' => $books->count(),
        ];
    }

    /**
     * Sérialisation détaillée d'un livre pour le formulaire admin.
     *
     * @return array<string, mixed>
     */
    public function show(Book $book): array
    {
        $book->load(['language', 'defaultCategory.parent', 'defaultLevel', 'defaultSubject'])
            ->loadCount('listings');

        $unassignedCount = $book->isbn_13
            ? Listing::whereNull('book_id')->where('isbn_13', $book->isbn_13)->count()
            : 0;

        return [
            'id' => $book->id,
            'isbn_13' => $book->isbn_13,
            'title' => $book->title,
            'normalized_title' => $book->normalized_title,
            'authors' => array_values((array) ($book->authors ?? [])),
            'publisher' => $book->publisher,
            'description' => $book->description,
            'publication_date' => $book->publication_date?->format('Y-m-d'),
            'language_id' => $book->language_id,
            'language' => $book->language ? [
                'id' => $book->language->id,
                'code' => $book->language->code,
                'name_fr' => $book->language->name_fr,
            ] : null,
            'page_count' => $book->page_count,
            'indicative_price' => $book->indicative_price !== null ? (float) $book->indicative_price : null,
            'indicative_price_currency' => $book->indicative_price_currency ?: 'MAD',
            'cover_path' => $book->cover_path,
            'cover_source_url' => $book->cover_source_url,
            'cover_url' => $book->cover_url,
            'cover_thumbnail_url' => $book->cover_thumbnail_url,
            'cover_meta' => $this->coverService->getCoverMetadata($book),
            'metadata_source' => $book->metadata_source,
            'metadata_sources' => $book->metadata_sources ?? [],
            'default_category_id' => $book->default_category_id,
            'default_parent_category_id' => $book->defaultCategory?->parent_id,
            'default_level_id' => $book->default_level_id,
            'default_subject_id' => $book->default_subject_id,
            'breadcrumb' => $book->breadcrumb,
            'last_verified_at' => $book->last_verified_at?->toIso8601String(),
            'created_at' => $book->created_at?->toIso8601String(),
            'updated_at' => $book->updated_at?->toIso8601String(),
            'listings_count' => (int) ($book->listings_count ?? 0),
            'unassigned_listings_count' => $unassignedCount,
        ];
    }

    /**
     * Crée un nouveau livre dans le catalogue (avec éventuel téléchargement ou upload de couverture).
     *
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, ?UploadedFile $coverFile = null): Book
    {
        $payload = $this->prepareAttributes($data, null);
        $book = Book::withoutSyncingToSearch(fn () => Book::create($payload));

        try {
            if ($coverFile !== null) {
                $book = $this->coverService->replaceFromUpload($book, $coverFile);
            } elseif (! empty($data['cover_import_url'])) {
                $book = $this->coverService->replaceFromUrl($book, (string) $data['cover_import_url']);
            } else {
                $book->syncSearchNow();
            }
        } catch (\Throwable $e) {
            Book::withoutSyncingToSearch(fn () => $book->delete());
            throw $e;
        }

        return $book->fresh();
    }

    /**
     * Met à jour tous les champs d'un livre existant.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(Book $book, array $data): Book
    {
        $payload = $this->prepareAttributes($data, $book);
        Book::withoutSyncingToSearch(function () use ($book, $payload) {
            $book->fill($payload);
            $book->save();
        });

        $fresh = $book->fresh();
        $fresh->syncSearchNow();

        return $fresh;
    }

    /**
     * Rattache au livre les annonces saisies manuellement (book_id IS NULL) ayant le même ISBN-13.
     */
    public function attachUnassignedListings(Book $book): int
    {
        if (! $book->isbn_13) {
            return 0;
        }

        return Listing::whereNull('book_id')
            ->where('isbn_13', $book->isbn_13)
            ->update(['book_id' => $book->id]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeSummary(Book $book): array
    {
        return [
            'id' => $book->id,
            'isbn_13' => $book->isbn_13,
            'title' => $book->title,
            'authors' => array_values((array) ($book->authors ?? [])),
            'publisher' => $book->publisher,
            'cover_path' => $book->cover_path,
            'cover_url' => $book->cover_url,
            'cover_thumbnail_url' => $book->cover_thumbnail_url,
            'default_category_id' => $book->default_category_id,
            'category_name' => $book->defaultCategory?->name_fr,
            'listings_count' => (int) ($book->listings_count ?? 0),
            'last_verified_at' => $book->last_verified_at?->toIso8601String(),
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function prepareAttributes(array $data, ?Book $existing): array
    {
        $isbn = array_key_exists('isbn_13', $data)
            ? $this->normalizeIsbnTo13($data['isbn_13'])
            : $existing?->isbn_13;

        if (array_key_exists('isbn_13', $data) && trim((string) ($data['isbn_13'] ?? '')) !== '' && $isbn === null) {
            throw ValidationException::withMessages([
                'isbn_13' => 'ISBN invalide (10 ou 13 chiffres requis).',
            ]);
        }

        if ($isbn !== null) {
            $dup = Book::where('isbn_13', $isbn)
                ->when($existing, fn ($q) => $q->where('id', '!=', $existing->id))
                ->first(['id', 'title']);
            if ($dup) {
                throw ValidationException::withMessages([
                    'isbn_13' => "Un livre existe déjà avec cet ISBN (#{$dup->id} — {$dup->title}).",
                ]);
            }
        }

        $title = trim((string) ($data['title'] ?? $existing?->title ?? ''));
        $authors = $this->normalizeAuthors($data['authors'] ?? ($existing?->authors ?? []));
        $pubDate = $this->normalizePublicationDate($data['publication_date'] ?? null, $existing);

        $categoryId = array_key_exists('default_category_id', $data)
            ? ($data['default_category_id'] ? (int) $data['default_category_id'] : null)
            : $existing?->default_category_id;

        $levelId = array_key_exists('default_level_id', $data)
            ? ($data['default_level_id'] ? (int) $data['default_level_id'] : null)
            : $existing?->default_level_id;

        $subjectId = array_key_exists('default_subject_id', $data)
            ? ($data['default_subject_id'] ? (int) $data['default_subject_id'] : null)
            : $existing?->default_subject_id;

        [$levelId, $subjectId, $computedBreadcrumb] = $this->reconcileTaxonomy($categoryId, $levelId, $subjectId);

        $breadcrumb = array_key_exists('breadcrumb', $data) && trim((string) $data['breadcrumb']) !== ''
            ? trim((string) $data['breadcrumb'])
            : ($computedBreadcrumb ?? $existing?->breadcrumb);

        $sources = $data['metadata_sources'] ?? ($existing?->metadata_sources ?? []);
        if (is_string($sources)) {
            $sources = array_values(array_filter(array_map('trim', explode(',', $sources))));
        }

        return [
            'isbn_13' => $isbn,
            'title' => $title,
            'normalized_title' => $this->normalizeTitle($title),
            'authors' => $authors,
            'publisher' => array_key_exists('publisher', $data) ? $this->nullableTrim($data['publisher']) : $existing?->publisher,
            'description' => array_key_exists('description', $data) ? $this->nullableTrim($data['description']) : $existing?->description,
            'publication_date' => $pubDate,
            'language_id' => array_key_exists('language_id', $data)
                ? ($data['language_id'] ? (int) $data['language_id'] : null)
                : $existing?->language_id,
            'page_count' => array_key_exists('page_count', $data)
                ? ($data['page_count'] !== null && $data['page_count'] !== '' ? (int) $data['page_count'] : null)
                : $existing?->page_count,
            'indicative_price' => array_key_exists('indicative_price', $data)
                ? ($data['indicative_price'] !== null && $data['indicative_price'] !== '' ? (float) $data['indicative_price'] : null)
                : $existing?->indicative_price,
            'indicative_price_currency' => strtoupper(trim((string) ($data['indicative_price_currency'] ?? $existing?->indicative_price_currency ?? 'MAD'))) ?: 'MAD',
            'metadata_source' => array_key_exists('metadata_source', $data)
                ? $this->nullableTrim($data['metadata_source'])
                : ($existing?->metadata_source ?? 'admin_manual'),
            'metadata_sources' => array_values((array) $sources),
            'default_category_id' => $categoryId,
            'default_level_id' => $levelId,
            'default_subject_id' => $subjectId,
            'breadcrumb' => $breadcrumb,
            'last_verified_at' => now(),
        ];
    }

    /**
     * @return array{0: ?int, 1: ?int, 2: ?string}
     */
    private function reconcileTaxonomy(?int $categoryId, ?int $levelId, ?int $subjectId): array
    {
        if (! $categoryId) {
            return [$levelId, $subjectId, null];
        }

        $category = Category::with('parent')->find($categoryId);
        if (! $category) {
            return [$levelId, $subjectId, null];
        }

        $root = $category->parent ?? $category;
        $breadcrumb = $category->parent
            ? "{$category->parent->name_fr} > {$category->name_fr}"
            : $category->name_fr;

        $rootName = mb_strtolower((string) ($root->name_fr ?? ''));
        $isScolaireOrUniv = str_contains($rootName, 'scolaire') || str_contains($rootName, 'universitaire');

        if (! $isScolaireOrUniv) {
            $naLevelId = $levelId ?: Level::where('code', 'NON_APPLICABLE')->value('id');
            $naSubjectId = $subjectId ?: Subject::where('code', 'NON_APPLICABLE')->value('id');

            return [$naLevelId, $naSubjectId, $breadcrumb];
        }

        return [$levelId, $subjectId, $breadcrumb];
    }

    /**
     * @param  mixed  $rawAuthors
     * @return string[]
     */
    private function normalizeAuthors(mixed $rawAuthors): array
    {
        if (is_string($rawAuthors)) {
            $trimmed = trim($rawAuthors);
            if (str_starts_with($trimmed, '[')) {
                $decoded = json_decode($trimmed, true);
                if (is_array($decoded)) {
                    $rawAuthors = $decoded;
                } else {
                    $rawAuthors = preg_split('/[,;]+/', $trimmed) ?: [];
                }
            } else {
                $rawAuthors = preg_split('/[,;]+/', $trimmed) ?: [];
            }
        }
        if (! is_array($rawAuthors)) {
            return [];
        }

        return array_values(array_unique(array_filter(array_map(
            fn ($a) => trim((string) $a),
            $rawAuthors
        ), fn ($a) => $a !== '')));
    }

    private function normalizePublicationDate(mixed $rawDate, ?Book $existing): ?string
    {
        if ($rawDate === null) {
            return $existing?->publication_date?->format('Y-m-d');
        }

        $str = trim((string) $rawDate);
        if ($str === '') {
            return null;
        }
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $str)) {
            return $str;
        }
        if (preg_match('/^\d{4}-\d{2}$/', $str)) {
            return "{$str}-01";
        }
        if (preg_match('/^\d{4}$/', $str)) {
            return "{$str}-01-01";
        }

        return $existing?->publication_date?->format('Y-m-d');
    }

    private function normalizeIsbnTo13(mixed $raw): ?string
    {
        return Isbn::normalizeTo13($raw);
    }

    private function normalizeTitle(string $title): string
    {
        return Str::ascii(mb_strtolower(trim($title)));
    }

    private function nullableTrim(mixed $value): ?string
    {
        $str = trim((string) ($value ?? ''));

        return $str === '' ? null : $str;
    }
}
