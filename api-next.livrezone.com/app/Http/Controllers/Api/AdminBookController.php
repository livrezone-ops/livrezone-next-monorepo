<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Book;
use App\Services\AdminBookService;
use App\Services\BookCoverService;
use App\Services\BookScraperClientService;
use App\Services\BookScraperSettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AdminBookController extends Controller
{
    public function index(Request $request, AdminBookService $bookService): JsonResponse
    {
        return response()->json($bookService->search($request->only(['q', 'filter', 'limit'])));
    }

    public function show(Book $book, AdminBookService $bookService): JsonResponse
    {
        return response()->json([
            'book' => $bookService->show($book),
        ]);
    }

    public function store(Request $request, AdminBookService $bookService): JsonResponse
    {
        $validated = $this->validateBookPayload($request, isCreate: true);

        try {
            $book = $bookService->create($validated, $request->file('cover_image'));
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'message' => 'Livre ajouté au catalogue.',
            'book' => $bookService->show($book),
        ], 201);
    }

    public function update(Request $request, Book $book, AdminBookService $bookService): JsonResponse
    {
        $validated = $this->validateBookPayload($request, isCreate: false);
        $updated = $bookService->update($book, $validated);

        return response()->json([
            'message' => 'Fiche livre mise à jour.',
            'book' => $bookService->show($updated),
        ]);
    }

    public function uploadCover(
        Request $request,
        Book $book,
        BookCoverService $coverService,
        AdminBookService $bookService
    ): JsonResponse {
        $validated = $request->validate([
            'cover_image' => ['nullable', 'image', 'max:8192'],
            'image_url' => ['nullable', 'url', 'max:2000'],
        ]);

        if (! $request->hasFile('cover_image') && empty($validated['image_url'])) {
            throw ValidationException::withMessages([
                'cover_image' => 'Fournissez un fichier image ou une URL d’image.',
            ]);
        }

        try {
            $updated = $request->hasFile('cover_image')
                ? $coverService->replaceFromUpload($book, $request->file('cover_image'))
                : $coverService->replaceFromUrl($book, (string) $validated['image_url']);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'message' => 'Couverture enregistrée et miniatures générées.',
            'book' => $bookService->show($updated),
        ]);
    }

    public function searchCovers(
        Request $request,
        Book $book,
        BookScraperClientService $scraperClient
    ): JsonResponse {
        $validated = $request->validate([
            'title' => ['nullable', 'string', 'max:255'],
            'author' => ['nullable', 'string', 'max:255'],
        ]);

        $title = $validated['title'] ?? $book->title;
        $author = $validated['author'] ?? (is_array($book->authors) ? ($book->authors[0] ?? null) : null);

        try {
            $result = $scraperClient->searchCovers($book->isbn_13, $title, $author);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 502);
        }

        return response()->json($result);
    }

    public function lookup(Request $request, BookScraperClientService $scraperClient): JsonResponse
    {
        $validated = $request->validate([
            'isbn' => ['nullable', 'string', 'max:32'],
            'title' => ['nullable', 'string', 'max:255'],
            'author' => ['nullable', 'string', 'max:255'],
            'probe_covers' => ['nullable', 'boolean'],
        ]);

        if (empty($validated['isbn']) && empty($validated['title'])) {
            throw ValidationException::withMessages([
                'isbn' => 'Renseignez au moins un ISBN ou un titre pour lancer la recherche externe.',
            ]);
        }

        try {
            $result = $scraperClient->lookup(
                $validated['isbn'] ?? null,
                $validated['title'] ?? null,
                $validated['author'] ?? null,
                (bool) ($validated['probe_covers'] ?? true)
            );
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 502);
        }

        return response()->json($result);
    }

    public function classify(Request $request, BookScraperClientService $scraperClient): JsonResponse
    {
        $validated = $request->validate([
            'isbn_13' => ['nullable', 'string', 'max:32'],
            'title' => ['required', 'string', 'max:255'],
            'authors' => ['nullable'],
            'publisher' => ['nullable', 'string', 'max:255'],
            'language' => ['nullable', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:5000'],
        ]);

        try {
            $result = $scraperClient->classify($validated);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($result);
    }

    public function attachListings(Book $book, AdminBookService $bookService): JsonResponse
    {
        $attached = $bookService->attachUnassignedListings($book);

        return response()->json([
            'message' => $attached > 0
                ? "{$attached} annonce(s) rattachée(s) à ce livre."
                : 'Aucune annonce en attente de rattachement pour cet ISBN.',
            'attached_count' => $attached,
            'book' => $bookService->show($book->fresh()),
        ]);
    }

    public function scraperSettings(
        BookScraperSettingsService $settingsService,
        BookScraperClientService $scraperClient
    ): JsonResponse {
        return response()->json([
            'settings' => $settingsService->getPublicSettings(),
            'health' => $scraperClient->health(),
        ]);
    }

    public function updateScraperSettings(
        Request $request,
        BookScraperSettingsService $settingsService,
        BookScraperClientService $scraperClient
    ): JsonResponse {
        $validated = $request->validate([
            'google_books_api_key' => ['nullable', 'string', 'max:255'],
            'clear_google_books_api_key' => ['nullable', 'boolean'],
            'gemini_api_key' => ['nullable', 'string', 'max:255'],
            'clear_gemini_api_key' => ['nullable', 'boolean'],
            'gemini_model' => ['nullable', 'string', 'max:100'],
            'timeout_seconds' => ['nullable', 'integer', 'min:3', 'max:45'],
            'sources' => ['nullable', 'array'],
            'sources.*.id' => ['required_with:sources', 'string', 'max:64'],
            'sources.*.name' => ['nullable', 'string', 'max:120'],
            'sources.*.enabled' => ['nullable', 'boolean'],
            'sources.*.priority' => ['nullable', 'integer', 'min:1', 'max:999'],
            'sources.*.type' => ['nullable', 'in:native,builtin,custom_json,custom_html'],
            'sources.*.url_template' => ['nullable', 'string', 'max:500'],
            'sources.*.api_key' => ['nullable', 'string', 'max:255'],
            'sources.*.clear_api_key' => ['nullable', 'boolean'],
            'sources.*.headers' => ['nullable', 'array'],
            'sources.*.selectors' => ['nullable', 'array'],
        ]);

        return response()->json([
            'message' => 'Paramètres du scraper enregistrés.',
            'settings' => $settingsService->updateSettings($validated),
            'health' => $scraperClient->health(),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function validateBookPayload(Request $request, bool $isCreate): array
    {
        return $request->validate([
            'isbn_13' => ['nullable', 'string', 'max:20'],
            'title' => [$isCreate ? 'required' : 'sometimes', 'required', 'string', 'max:255'],
            'authors' => ['nullable'],
            'publisher' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:20000'],
            'publication_date' => ['nullable', 'string', 'max:32'],
            'language_id' => ['nullable', 'integer', 'exists:languages,id'],
            'page_count' => ['nullable', 'integer', 'min:1', 'max:50000'],
            'indicative_price' => ['nullable', 'numeric', 'min:0', 'max:999999'],
            'indicative_price_currency' => ['nullable', 'string', 'size:3'],
            'metadata_source' => ['nullable', 'string', 'max:100'],
            'metadata_sources' => ['nullable'],
            'default_category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'default_level_id' => ['nullable', 'integer', 'exists:levels,id'],
            'default_subject_id' => ['nullable', 'integer', 'exists:subjects,id'],
            'breadcrumb' => ['nullable', 'string', 'max:255'],
            'cover_image' => ['nullable', 'image', 'max:8192'],
            'cover_import_url' => ['nullable', 'url', 'max:2000'],
        ]);
    }
}
