<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\ListingUpsertRequest;
use App\Models\Book;
use App\Models\Category;
use App\Models\Listing;
use App\Services\BookDataFetcherService;
use App\Services\ImageUploadService;
use App\Services\ListingBulkPublishService;
use App\Services\ListingImageService;
use App\Services\ListingProcessorService;
use App\Services\ListingValidationService;
use App\Services\SubscriptionService;
use App\Services\TelegramNotificationService;
use App\Services\ThumbnailService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

class ListingManagerController extends Controller
{
    public function __construct(
        protected ImageUploadService $imageUploadService,
        protected ListingImageService $listingImageService,
        protected ListingProcessorService $listingProcessorService,
        protected BookDataFetcherService $bookDataFetcherService,
        protected ListingValidationService $validationService
    ) {}

    public function show(Request $request, Listing $listing)
    {
        if (! $request->user()->can('update', $listing)) {
            abort(403, 'Non autorisé');
        }

        $listing->load(['book', 'category', 'level', 'subject', 'language', 'images']);
        if ($listing->book) {
            $listing->book->setAppends(['cover_url']);
        }

        return response()->json(['listing' => $listing]);
    }

    public function store(ListingUpsertRequest $request)
    {
        $user = $request->user();
        $subscriptionService = app(SubscriptionService::class);

        if ($subscriptionService->hasReachedListingLimit($user->profile)) {
            return response()->json([
                'message' => "Vous avez atteint la limite de {$subscriptionService->getMaxListings($user->profile)} annonces gratuites. Veuillez passer à l'offre Pro pour publier sans limites.",
            ], 403);
        }

        $validated = $request->validated();

        // Pipeline commun : relations, livre lié, auteur/éditeur, vérification quota galerie
        [$category, $levelId, $subjectId] = $this->resolveTaxonomy($request, $validated);
        [$book, $bookId] = $this->resolveBook($validated, null);
        [$author, $publisher] = $this->listingProcessorService->resolveAuthorPublisher($book, $validated);

        $galleryFiles = array_values(array_filter((array) $request->file('gallery_images', [])));
        $hasPrimaryCover = $request->hasFile('cover_image')
            || ! empty($request->input('cover_source_url'))
            || ($book !== null && trim((string) ($book->cover_path ?? '')) !== '');

        $this->listingImageService->assertWithinQuota($user, null, $hasPrimaryCover, 0, count($galleryFiles));

        [$coverPath, $coverSourceUrl] = $this->resolveCover($request, $book, null);
        $hasUploadedMedia = $request->hasFile('cover_image') || count($galleryFiles) > 0;

        $status = $this->validationService->determineStatus(
            $validated,
            $book,
            $hasUploadedMedia
        );

        $payload = [
            'user_id' => $request->user()->id,
            'listing_type' => 'single',
            'book_id' => $bookId,
            'title' => $validated['title'],
            'author' => $author,
            'publisher' => $publisher,
            'description' => $validated['description'] ?? '',
            'book_condition' => $validated['book_condition'],
            'price' => (int) $validated['price'],
            'discount_price' => isset($validated['discount_price']) ? (int) $validated['discount_price'] : null,
            'currency' => 'MAD',
            'quantity' => $validated['quantity'] ?? 1,
            'cover_path' => $coverPath,
            'cover_source_url' => $coverSourceUrl,
            'category_id' => $category->id,
            'level_id' => $levelId,
            'subject_id' => $subjectId,
            'language_id' => $validated['language_id'] ?? null,
            'isbn_13' => $validated['isbn_13'] ?? null,
            'status' => $status,
            'submitted_at' => now(),
        ];

        $listing = Listing::create($payload);

        if (! empty($galleryFiles)) {
            $this->listingImageService->syncImages($listing, $galleryFiles);
        }

        // Miniatures paresseuses (160/320) de la couverture sollicitée — échec silencieux
        ThumbnailService::ensureThumbnailsExist($listing->cover_path);

        try {
            app(TelegramNotificationService::class)->notifyAdminNewListing($listing);
        } catch (\Exception $e) {
            Log::error('Erreur envoi Telegram: '.$e->getMessage());
        }

        return response()->json([
            'message' => 'Annonce créée avec succès, en attente de validation',
            'listing' => $listing->load('images'),
        ], 201);
    }

    /**
     * Insertion en bulk d'annonces (notamment après scan photo multi-ISBN).
     */
    public function bulkStore(Request $request, ListingBulkPublishService $bulkService)
    {
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:20'],
            'items.*.book_id' => ['nullable', 'integer', 'exists:books,id'],
            'items.*.title' => ['required', 'string', 'max:255'],
            'items.*.author' => ['nullable', 'string', 'max:255'],
            'items.*.publisher' => ['nullable', 'string', 'max:255'],
            'items.*.description' => ['nullable', 'string'],
            'items.*.book_condition' => ['required', 'in:neuf,occas'],
            'items.*.price' => ['required', 'integer', 'min:0'],
            'items.*.discount_price' => ['nullable', 'integer', 'min:0'],
            'items.*.quantity' => ['nullable', 'integer', 'min:1'],
            'items.*.category_id' => ['required', 'exists:categories,id'],
            'items.*.level_id' => ['nullable', 'integer'],
            'items.*.subject_id' => ['nullable', 'integer'],
            'items.*.language_id' => ['nullable', 'exists:languages,id'],
            'items.*.isbn_13' => ['nullable', 'string', 'regex:/^\d{13}$/'],
            'items.*.cover_source_url' => ['nullable', 'url'],
        ]);

        $result = $bulkService->publishBatch($request->user(), $validated['items']);

        return response()->json($result, $result['created_count'] > 0 ? 201 : 422);
    }

    public function update(ListingUpsertRequest $request, Listing $listing)
    {
        if (! $request->user()->can('update', $listing)) {
            abort(403, 'Non autorisé');
        }

        return $this->performUpdate($request, $listing);
    }

    /**
     * Pipeline de mise à jour partagé : vendeur (update, protégé par
     * ListingPolicy@update — propriétaire seul) et modération admin
     * (AdminController::updateListing — autorisation garantie par le
     * middleware 'admin' de la route, sans check propriétaire ici).
     */
    public function performUpdate(ListingUpsertRequest $request, Listing $listing)
    {
        $validated = $request->validated();

        // Pipeline commun : relations, livre lié, auteur/éditeur, quota galerie
        [$category, $levelId, $subjectId] = $this->resolveTaxonomy($request, $validated);
        [$book, $bookId] = $this->resolveBook($validated, $listing);
        [$author, $publisher] = $this->listingProcessorService->resolveAuthorPublisher($book, $validated);

        $galleryFiles = array_values(array_filter((array) $request->file('gallery_images', [])));
        $removeIds = array_values(array_unique(array_map('intval', (array) $request->input('remove_image_ids', []))));
        $removeCover = $request->boolean('remove_cover');

        // Si l'annonce possède déjà une photo importée par le vendeur et qu'on lui
        // associe un livre du catalogue avec couverture officielle, on bascule la photo
        // vendeur dans `listing_images` (2e image) au lieu de la perdre ou de masquer la couv.
        $hasBookCatalogCover = $book !== null && trim((string) ($book->cover_path ?? '')) !== '';
        $existingCoverPath = trim((string) ($listing->cover_path ?? ''));
        $shouldMoveUserCoverToGallery = $hasBookCatalogCover
            && ! $request->hasFile('cover_image')
            && ! $removeCover
            && Listing::isUserUploadedCover($existingCoverPath);

        $hasPrimaryCover = $request->hasFile('cover_image')
            || (! $book && ! empty($request->input('cover_source_url')) && (! $listing->cover_path || $removeCover))
            || ($removeCover
                ? $hasBookCatalogCover
                : ($existingCoverPath !== ''
                    || trim((string) ($listing->cover_source_url ?? '')) !== ''
                    || $hasBookCatalogCover));

        $keptExistingCount = $this->listingImageService->countKeptImages($listing, $removeIds)
            + ($shouldMoveUserCoverToGallery && ! $listing->images()->where('path', $existingCoverPath)->exists() ? 1 : 0);
        $this->listingImageService->assertWithinQuota(
            $request->user(),
            $listing,
            $hasPrimaryCover,
            $keptExistingCount,
            count($galleryFiles)
        );

        [$coverPath, $coverSourceUrl] = $this->resolveCover(
            $request,
            $book,
            $listing,
            $removeCover,
            $shouldMoveUserCoverToGallery
        );

        // Déterminer si les données principales ont été altérées
        $hasNewImages = $request->hasFile('cover_image') || count($galleryFiles) > 0;
        $mainDataChanged = $hasNewImages;

        if (! $mainDataChanged) {
            $normalizedTitle = mb_strtolower(trim($validated['title']));
            $normalizedOldTitle = mb_strtolower(trim($listing->title));

            $normalizedDesc = mb_strtolower(trim($validated['description'] ?? ''));
            $normalizedOldDesc = mb_strtolower(trim($listing->description ?? ''));

            $newIsbn = $validated['isbn_13'] ?? null;
            $oldIsbn = $listing->isbn_13;

            if ($normalizedTitle !== $normalizedOldTitle || $normalizedDesc !== $normalizedOldDesc || $newIsbn !== $oldIsbn) {
                $mainDataChanged = true;
            }
        }

        $status = $listing->status;

        if ($mainDataChanged) {
            $status = $this->validationService->determineStatus(
                $validated,
                $book,
                $hasNewImages
            );
        }

        $payload = [
            'book_id' => $bookId,
            'title' => $validated['title'],
            'author' => $author,
            'publisher' => $publisher,
            'description' => $validated['description'] ?? '',
            'book_condition' => $validated['book_condition'],
            'price' => (int) $validated['price'],
            'discount_price' => isset($validated['discount_price']) ? (int) $validated['discount_price'] : null,
            'quantity' => $validated['quantity'] ?? $listing->quantity ?? 1,
            'category_id' => $category->id,
            'level_id' => $levelId,
            'subject_id' => $subjectId,
            'language_id' => $validated['language_id'] ?? null,
            'isbn_13' => $validated['isbn_13'] ?? null,
            'cover_path' => $coverPath,
            'cover_source_url' => $coverSourceUrl,
            'status' => $status,
            'submitted_at' => now(),
        ];

        $oldStatus = $listing->status;
        $listing->update($payload);

        if ($shouldMoveUserCoverToGallery) {
            $this->listingImageService->moveCoverToGallery($listing, $existingCoverPath);
        }

        if (! empty($galleryFiles) || ! empty($removeIds) || $removeCover) {
            $this->listingImageService->syncImages($listing, $galleryFiles, $removeIds);
        }

        // Miniatures paresseuses (160/320) si la couverture a changé — échec silencieux
        ThumbnailService::ensureThumbnailsExist($listing->cover_path);

        if ($oldStatus === 'published' && $status === 'pending_admin') {
            try {
                app(TelegramNotificationService::class)->notifyAdminNewListing($listing);
            } catch (\Exception $e) {
                Log::error('Erreur envoi Telegram update: '.$e->getMessage());
            }
        }

        return response()->json([
            'message' => 'Annonce mise à jour avec succès',
            'listing' => $listing->load('images'),
        ]);
    }

    /**
     * Résolution partagée des relations catégorie / niveau / matière
     * (store et update).
     *
     * @param  array<string, mixed>  $validated
     * @return array{0: Category, 1: int|null, 2: int|null}
     */
    private function resolveTaxonomy(ListingUpsertRequest $request, array $validated): array
    {
        $category = Category::with(['levels', 'subjects'])->findOrFail($validated['category_id']);
        $this->listingProcessorService->validateCategoryParent($category, $request->input('parent_category_id'));

        [$levelId, $subjectId] = $this->listingProcessorService->resolveLevelSubject(
            $category,
            $validated['level_id'] ?? null,
            $validated['subject_id'] ?? null
        );

        return [$category, $levelId, $subjectId];
    }

    /**
     * Recherche du livre lié : priorité book_id, sinon ISBN.
     * En update, repli sur le livre déjà lié si aucun nouveau n'a été trouvé.
     *
     * @param  array<string, mixed>  $validated
     * @return array{0: Book|null, 1: int|null}
     */
    private function resolveBook(array $validated, ?Listing $existing): array
    {
        if ($existing !== null) {
            $bookId = $validated['book_id'] ?? $existing->book_id;
            $book = null;

            if (! empty($validated['book_id'])) {
                $book = Book::find($validated['book_id']);
            } elseif (! empty($validated['isbn_13'])) {
                $book = $this->bookDataFetcherService->findBookByIsbn($validated['isbn_13']);
            }

            if ($book) {
                $bookId = $book->id;
            }

            // Repli sur le livre déjà lié si aucun nouveau n'a été trouvé par ISBN
            if ($book === null && $existing->book_id) {
                $book = $existing->book;
            }

            return [$book, $bookId];
        }

        $bookId = $validated['book_id'] ?? null;
        $book = null;

        if ($bookId) {
            $book = Book::find($bookId);
        } elseif (! empty($validated['isbn_13'])) {
            $book = $this->bookDataFetcherService->findBookByIsbn($validated['isbn_13']);
            if ($book) {
                $bookId = $book->id;
            }
        }

        return [$book, $bookId];
    }

    /**
     * Gestion de la couverture : priorité à l'upload utilisateur,
     * sinon couverture du livre catalogue (en création, ou en update
     * uniquement si le listing n'a pas encore de couverture).
     *
     * @return array{0: string|null, 1: string|null}
     */
    private function resolveCover(
        ListingUpsertRequest $request,
        ?Book $book,
        ?Listing $existing,
        bool $removeCover = false,
        bool $moveExistingToGallery = false
    ): array
    {
        $coverPath = $existing?->cover_path;
        $coverSourceUrl = $existing?->cover_source_url;

        if ($existing && $removeCover && ! $request->hasFile('cover_image')) {
            if ($coverPath && Listing::isUserUploadedCover($coverPath)) {
                Storage::disk('public')->delete($coverPath);
            }
            $coverPath = null;
            $coverSourceUrl = null;
        }

        if ($book && ! $request->hasFile('cover_image') && (! $existing || ! $coverPath || $moveExistingToGallery)) {
            $coverPath = $book->cover_path;
            $coverSourceUrl = $book->cover_source_url;
        }

        if ($request->hasFile('cover_image')) {
            // En update : suppression de l'ancienne couverture locale (uploads utilisateurs uniquement)
            if ($existing && $coverPath && Listing::isUserUploadedCover($coverPath)) {
                Storage::disk('public')->delete($coverPath);
            }

            $coverPath = $this->imageUploadService->storeCover($request->file('cover_image'));
            $coverSourceUrl = null;
        } elseif (! $book && ! empty($request->input('cover_source_url')) && (! $existing || ! $coverPath)) {
            // Couverture récupérée depuis la recherche externe sur /annonces/create :
            // stockée localement dans covers/users/* (impacte uniquement `listings`, jamais `books`).
            $remoteUrl = trim((string) $request->input('cover_source_url'));
            $downloaded = $this->imageUploadService->storeCoverFromUrl($remoteUrl);
            if ($downloaded) {
                $coverPath = $downloaded;
                $coverSourceUrl = $remoteUrl;
            } else {
                $coverSourceUrl = $remoteUrl;
            }
        }

        return [$coverPath, $coverSourceUrl];
    }
}
