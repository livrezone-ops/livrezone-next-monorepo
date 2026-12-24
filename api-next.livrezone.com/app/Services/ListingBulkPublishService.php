<?php

namespace App\Services;

use App\Models\Book;
use App\Models\Category;
use App\Models\Listing;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class ListingBulkPublishService
{
    public function __construct(
        protected ImageUploadService $imageUploadService,
        protected ListingProcessorService $listingProcessorService,
        protected BookDataFetcherService $bookDataFetcherService,
        protected ListingValidationService $validationService,
        protected SubscriptionService $subscriptionService
    ) {}

    /**
     * Crée un lot d'annonces (insertion en bulk depuis le scan multi-ISBN).
     * Une erreur sur un élément n'interrompt pas la création des suivants.
     *
     * @param  array<int, array<string, mixed>>  $items
     * @return array{created_count: int, failed_count: int, created: array<int, array<string, mixed>>, errors: array<int, array<string, mixed>>}
     */
    public function publishBatch(User $user, array $items): array
    {
        $created = [];
        $errors = [];

        foreach ($items as $index => $item) {
            if ($this->subscriptionService->hasReachedListingLimit($user->profile)) {
                $limit = $this->subscriptionService->getMaxListings($user->profile);
                $errors[] = [
                    'index' => $index,
                    'isbn_13' => $item['isbn_13'] ?? null,
                    'title' => $item['title'] ?? null,
                    'message' => "Limite de {$limit} annonces gratuites atteinte.",
                ];

                continue;
            }

            try {
                $listing = $this->createSingle($user, $item);
                $created[] = [
                    'index' => $index,
                    'id' => $listing->id,
                    'isbn_13' => $listing->isbn_13,
                    'title' => $listing->title,
                    'status' => $listing->status,
                    'price' => $listing->price,
                ];
            } catch (ValidationException $e) {
                $first = collect($e->errors())->flatten()->first() ?: 'Données invalides.';
                $errors[] = [
                    'index' => $index,
                    'isbn_13' => $item['isbn_13'] ?? null,
                    'title' => $item['title'] ?? null,
                    'message' => (string) $first,
                ];
            } catch (\Throwable $e) {
                Log::error('Erreur publication bulk listing: '.$e->getMessage(), [
                    'user_id' => $user->id,
                    'index' => $index,
                ]);
                $errors[] = [
                    'index' => $index,
                    'isbn_13' => $item['isbn_13'] ?? null,
                    'title' => $item['title'] ?? null,
                    'message' => $e->getMessage(),
                ];
            }
        }

        return [
            'created_count' => count($created),
            'failed_count' => count($errors),
            'created' => $created,
            'errors' => $errors,
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function createSingle(User $user, array $data): Listing
    {
        $category = Category::with(['levels', 'subjects'])->findOrFail($data['category_id']);
        [$levelId, $subjectId] = $this->listingProcessorService->resolveLevelSubject(
            $category,
            isset($data['level_id']) ? (int) $data['level_id'] : null,
            isset($data['subject_id']) ? (int) $data['subject_id'] : null
        );

        $book = null;
        $bookId = isset($data['book_id']) ? (int) $data['book_id'] : null;
        if ($bookId) {
            $book = Book::find($bookId);
        } elseif (! empty($data['isbn_13'])) {
            $book = $this->bookDataFetcherService->findBookByIsbn((string) $data['isbn_13']);
            $bookId = $book?->id;
        }

        [$author, $publisher] = $this->listingProcessorService->resolveAuthorPublisher($book, $data);

        $coverPath = null;
        $coverSourceUrl = null;
        if ($book) {
            $coverPath = $book->cover_path;
            $coverSourceUrl = $book->cover_source_url;
        } elseif (! empty($data['cover_source_url'])) {
            $remoteUrl = trim((string) $data['cover_source_url']);
            $coverPath = $this->imageUploadService->storeCoverFromUrl($remoteUrl);
            $coverSourceUrl = $remoteUrl;
        }

        $status = $this->validationService->determineStatus($data, $book, false);

        $listing = Listing::create([
            'user_id' => $user->id,
            'listing_type' => 'single',
            'book_id' => $bookId,
            'title' => (string) $data['title'],
            'author' => $author,
            'publisher' => $publisher,
            'description' => (string) ($data['description'] ?? ''),
            'book_condition' => (string) $data['book_condition'],
            'price' => (int) $data['price'],
            'discount_price' => isset($data['discount_price']) ? (int) $data['discount_price'] : null,
            'currency' => 'MAD',
            'quantity' => (int) ($data['quantity'] ?? 1),
            'cover_path' => $coverPath,
            'cover_source_url' => $coverSourceUrl,
            'category_id' => $category->id,
            'level_id' => $levelId,
            'subject_id' => $subjectId,
            'language_id' => isset($data['language_id']) ? (int) $data['language_id'] : null,
            'isbn_13' => $data['isbn_13'] ?? null,
            'status' => $status,
            'submitted_at' => now(),
        ]);

        ThumbnailService::ensureThumbnailsExist($coverPath);

        try {
            app(TelegramNotificationService::class)->notifyAdminNewListing($listing);
        } catch (\Throwable $e) {
            Log::error('Erreur envoi Telegram bulk: '.$e->getMessage());
        }

        return $listing;
    }
}
