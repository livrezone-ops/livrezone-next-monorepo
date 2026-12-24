<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Book;
use App\Models\Category;
use App\Services\BookAutocompleteService;
use App\Services\BookCatalogueService;
use App\Services\BookDetailService;
use App\Services\BookScraperClientService;
use App\Services\IsbnScanService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class BookController extends Controller
{
    /**
     * Recherche d'un livre par son code ISBN
     */
    public function searchByIsbn(Request $request)
    {
        $isbn = $request->query('isbn');

        if (! $isbn) {
            return response()->json(['message' => 'Veuillez fournir un code ISBN'], 400);
        }

        // Nettoyage basique (retirer les tirets éventuels)
        $isbn = str_replace('-', '', $isbn);

        $book = Book::where('isbn_13', $isbn)->first();

        if (! $book) {
            return response()->json(['message' => 'Livre introuvable pour cet ISBN'], 404);
        }

        return response()->json(['book' => $book]);
    }

    /**
     * Recherche dans la table books (catalogue).
     * Sécurisé via BookCatalogueService (Hard cap pagination).
     */
    public function publicSearch(Request $request)
    {
        return response()->json(
            app(BookCatalogueService::class)->search($request)
        );
    }

    /**
     * Endpoint d'autocomplétion ultra-rapide (Typeahead) via Meilisearch
     */
    public function autocomplete(Request $request)
    {
        return response()->json(
            app(BookAutocompleteService::class)->suggest($request)
        );
    }

    /**
     * Récupère un livre par son ID, son ISBN ou son Titre
     */
    public function show($identifier)
    {
        $book = app(BookDetailService::class)->getByIdentifier((string) $identifier);

        if (! $book) {
            return response()->json(['message' => 'Livre introuvable'], 404);
        }

        return response()->json(['book' => $book]);
    }

    /**
     * Livres similaires (maillage interne SEO, 06/09) : même rayon via
     * Meilisearch, hors fiche courante, complété par les fiches récentes si le
     * rayon est trop petit. Caché 6 h — appelé sur chaque fiche livre.
     */
    public function related(Book $book)
    {
        // Clé v4 + tableau PHP pur dans le cache (jamais une Collection/Eloquent) :
        // les entrées v1 sérialisées ressortent en « incomplete object » en prod.
        // v4 : exclut les catégories masquées de la navigation (19/09/2026).
        $hiddenIds = Category::hiddenIds();
        $books = Cache::remember('book:related4:'.$book->id, 21600, function () use ($book, $hiddenIds) {
            $hiddenClause = empty($hiddenIds) ? '' : ' AND NOT default_category_id IN ['.implode(', ', $hiddenIds).']';
            $filter = $book->default_category_id
                ? 'default_category_id = '.$book->default_category_id.' AND NOT id = '.$book->id.$hiddenClause
                : 'NOT id = '.$book->id.$hiddenClause;

            try {
                $ids = Book::search('', function ($meilisearch, $query) use ($filter) {
                    return $meilisearch->search($query, [
                        'filter' => $filter,
                        'limit' => 10,
                        'attributesToRetrieve' => ['id'],
                    ]);
                })->keys();
            } catch (\Throwable $e) {
                report($e);
                $ids = collect();
            }

            // Complément avec des fiches récentes si le rayon est trop petit.
            if ($ids->count() < 10) {
                $extra = Book::query()
                    ->whereNot('id', $book->id)
                    ->when($book->default_category_id, fn ($q) => $q->where('default_category_id', $book->default_category_id))
                    ->when(! empty($hiddenIds), fn ($q) => $q->whereNotIn('default_category_id', $hiddenIds))
                    ->whereNotNull('cover_path')
                    ->orderByDesc('updated_at')
                    ->limit(10 - $ids->count())
                    ->pluck('id');
                $ids = $ids->merge($extra)->unique()->take(10);
            }

            if ($ids->isEmpty()) {
                return [];
            }

            return Book::query()
                ->whereIn('id', $ids)
                ->select('id', 'isbn_13', 'title', 'authors', 'publisher', 'cover_path', 'cover_source_url')
                ->get()
                ->each(fn ($b) => $b->setAppends(['cover_url', 'cover_thumbnail_url']))
                // Ordre du résultat Meili (pertinence), pas celui du whereIn MySQL.
                ->sortBy(fn ($b) => array_search($b->id, $ids->all(), true))
                ->values()
                // Payload carte final en tableau pur — caché tel quel.
                ->map(fn ($b) => [
                    'id' => $b->id,
                    'isbn_13' => $b->isbn_13,
                    'title' => $b->title,
                    'authors' => $b->authors,
                    'publisher' => $b->publisher,
                    'cover_url' => $b->cover_url,
                    'cover_thumbnail_url' => $b->cover_thumbnail_url,
                ])
                ->all();
        });

        return response()->json(['data' => $books]);
    }

    /**
     * Recherche externe de repli pour /annonces/create (utilisateurs authentifiés).
     * N'écrit jamais dans la table `books` et ne révèle aucune source interne.
     */
    public function externalLookup(Request $request, BookScraperClientService $scraperClient)
    {
        $validated = $request->validate([
            'isbn' => ['nullable', 'string', 'max:32'],
            'title' => ['nullable', 'string', 'max:255'],
            'author' => ['nullable', 'string', 'max:255'],
        ]);

        if (empty($validated['isbn']) && empty($validated['title'])) {
            return response()->json([
                'message' => 'Renseignez un ISBN ou un titre.',
            ], 422);
        }

        try {
            $result = $scraperClient->lookup(
                $validated['isbn'] ?? null,
                $validated['title'] ?? null,
                $validated['author'] ?? null,
                true
            );
        } catch (\Throwable $e) {
            report($e);

            return response()->json([
                'found' => false,
                'message' => 'Recherche externe momentanément indisponible.',
            ], 502);
        }

        $meta = $result['metadata'] ?? [];
        $title = trim((string) ($meta['title'] ?? ''));
        $subtitle = trim((string) ($meta['subtitle'] ?? ''));
        $fullTitle = $title !== '' && $subtitle !== '' ? "{$title} : {$subtitle}" : $title;
        $covers = collect((array) ($result['covers'] ?? []))
            ->filter(fn ($c) => is_array($c) && ! empty($c['url']))
            ->map(fn ($c) => [
                'url' => (string) $c['url'],
                'width' => isset($c['width']) ? (int) $c['width'] : null,
                'height' => isset($c['height']) ? (int) $c['height'] : null,
            ])
            ->values()
            ->all();
        $bestCoverUrl = $covers[0]['url'] ?? null;

        return response()->json([
            'found' => (bool) ($result['found'] ?? false),
            'metadata' => [
                'isbn_13' => $meta['isbn_13'] ?? null,
                'title' => $fullTitle !== '' ? $fullTitle : null,
                'authors' => array_values((array) ($meta['authors'] ?? [])),
                'publisher' => $meta['publisher'] ?? null,
                'description' => $meta['description'] ?? null,
                'language_id' => $meta['language_id'] ?? null,
                'indicative_price' => $meta['indicative_price'] ?? null,
            ],
            'best_cover_url' => $bestCoverUrl,
            'covers' => $covers,
        ]);
    }

    /**
     * Détection multi-ISBN depuis une photo (100 % local sans IA via book-scraper)
     * + résolution catalogue/externe pour préremplissage simple ou bulk.
     */
    public function scanIsbn(Request $request, IsbnScanService $scanService)
    {
        $request->validate([
            'image' => ['required', 'image', 'mimes:jpeg,png,jpg,webp', 'max:12288'],
        ]);

        try {
            return response()->json(
                $scanService->scanAndResolve($request->file('image'))
            );
        } catch (\Throwable $e) {
            report($e);

            return response()->json([
                'message' => 'Erreur lors de la lecture photo ISBN : '.$e->getMessage(),
            ], 502);
        }
    }
}
