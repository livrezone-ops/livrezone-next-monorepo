<?php

namespace App\Services;

use App\Models\Category;
use App\Models\Language;
use App\Models\Level;
use App\Models\Subject;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Client HTTP interne vers le microservice Docker Python `book-scraper`.
 */
class BookScraperClientService
{
    public function __construct(
        protected BookScraperSettingsService $settingsService
    ) {}

    /**
     * Vérifie la disponibilité du conteneur Python.
     *
     * @return array{ok: bool, message: string}
     */
    public function health(): array
    {
        try {
            $resp = Http::timeout(3)->get($this->baseUrl().'/health');
            if ($resp->successful() && ($resp->json('status') === 'ok')) {
                return ['ok' => true, 'message' => 'Service book-scraper opérationnel'];
            }

            return ['ok' => false, 'message' => 'HTTP '.$resp->status()];
        } catch (\Throwable $e) {
            return ['ok' => false, 'message' => $e->getMessage()];
        }
    }

    /**
     * Recherche métadonnées + couvertures HD sur les sources externes configurées.
     *
     * @return array<string, mixed>
     */
    public function lookup(?string $isbn, ?string $title, ?string $author, bool $probeCovers = true): array
    {
        $runtime = $this->settingsService->getRuntimeConfig();

        $resp = $this->client($runtime['timeout_seconds'] + 10)->post($this->baseUrl().'/lookup', [
            'isbn' => $isbn ?: null,
            'title' => $title ?: null,
            'author' => $author ?: null,
            'sources' => $runtime['sources'],
            'tokens' => $runtime['tokens'],
            'timeout_seconds' => $runtime['timeout_seconds'],
            'probe_covers' => $probeCovers,
        ]);

        if (! $resp->successful()) {
            throw new RuntimeException($this->extractErrorMessage($resp, 'Erreur lors de la recherche externe'));
        }

        $payload = $resp->json();
        $langCode = $payload['metadata']['language_code'] ?? null;
        if ($langCode) {
            $lang = Language::where('code', strtolower((string) $langCode))->first(['id', 'name_fr', 'code']);
            $payload['metadata']['language_id'] = $lang?->id;
            $payload['metadata']['language_name'] = $lang?->name_fr;
        } else {
            $payload['metadata']['language_id'] = null;
        }

        return $payload;
    }

    /**
     * Recherche des couvertures alternatives HD pour un livre donné.
     *
     * @return array<string, mixed>
     */
    public function searchCovers(?string $isbn, ?string $title, ?string $author): array
    {
        $runtime = $this->settingsService->getRuntimeConfig();

        $resp = $this->client($runtime['timeout_seconds'] + 10)->post($this->baseUrl().'/covers', [
            'isbn' => $isbn ?: null,
            'title' => $title ?: null,
            'author' => $author ?: null,
            'sources' => $runtime['sources'],
            'tokens' => $runtime['tokens'],
            'timeout_seconds' => $runtime['timeout_seconds'],
        ]);

        if (! $resp->successful()) {
            throw new RuntimeException($this->extractErrorMessage($resp, 'Erreur lors de la recherche de couvertures'));
        }

        return $resp->json();
    }

    /**
     * Appelle Gemini via book-scraper avec la taxonomie exacte en base de données
     * et résout les IDs correspondants (default_category_id, default_level_id, default_subject_id).
     *
     * @param  array<string, mixed>  $bookData
     * @return array<string, mixed>
     */
    public function classify(array $bookData): array
    {
        $runtime = $this->settingsService->getRuntimeConfig();

        $parents = Category::with(['children' => fn ($q) => $q->where('is_active', true)->orderBy('sort_order')])
            ->whereNull('parent_id')
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->get();

        $levels = Level::where('is_active', true)->orderBy('rank')->get(['id', 'code', 'name_fr']);
        $subjects = Subject::where('is_active', true)->orderBy('name_fr')->get(['id', 'code', 'name_fr']);

        $taxonomy = [
            'categories' => $parents->map(fn ($p) => [
                'parent' => $p->name_fr,
                'children' => $p->children->pluck('name_fr')->values()->all(),
            ])->values()->all(),
            'levels' => $levels->pluck('name_fr')->values()->all(),
            'subjects' => $subjects->pluck('name_fr')->values()->all(),
        ];

        $authors = $bookData['authors'] ?? [];
        if (is_string($authors)) {
            $authors = array_values(array_filter(array_map('trim', explode(',', $authors))));
        }

        $resp = $this->client(35)->post($this->baseUrl().'/classify', [
            'isbn_13' => $bookData['isbn_13'] ?? null,
            'title' => (string) ($bookData['title'] ?? ''),
            'authors' => $authors,
            'publisher' => $bookData['publisher'] ?? null,
            'language' => $bookData['language'] ?? null,
            'description' => $bookData['description'] ?? null,
            'taxonomy' => $taxonomy,
            'tokens' => $runtime['tokens'],
        ]);

        if (! $resp->successful()) {
            throw new RuntimeException($this->extractErrorMessage($resp, 'Erreur lors de la classification IA'));
        }

        $res = $resp->json();

        // Résolution vers les IDs MariaDB exacts
        $parentModel = $parents->first(fn ($p) => mb_strtolower($p->name_fr) === mb_strtolower((string) ($res['category_parent'] ?? '')));
        $childModel = $parentModel
            ? $parentModel->children->first(fn ($c) => mb_strtolower($c->name_fr) === mb_strtolower((string) ($res['category_child'] ?? '')))
            : null;
        if (! $childModel && $parentModel) {
            $childModel = $parentModel->children->first();
        }

        $levelModel = $levels->first(fn ($l) => mb_strtolower($l->name_fr) === mb_strtolower((string) ($res['level'] ?? '')));
        $subjectModel = $subjects->first(fn ($s) => mb_strtolower($s->name_fr) === mb_strtolower((string) ($res['subject'] ?? '')));

        $breadcrumb = ($parentModel && $childModel)
            ? "{$parentModel->name_fr} > {$childModel->name_fr}"
            : ($res['category_parent'] ?? null);

        return [
            'category_parent' => $parentModel?->name_fr ?? ($res['category_parent'] ?? null),
            'category_child' => $childModel?->name_fr ?? ($res['category_child'] ?? null),
            'subject' => $subjectModel?->name_fr ?? ($res['subject'] ?? null),
            'level' => $levelModel?->name_fr ?? ($res['level'] ?? null),
            'default_category_id' => $childModel?->id ?? $parentModel?->id,
            'default_level_id' => $levelModel?->id,
            'default_subject_id' => $subjectModel?->id,
            'breadcrumb' => $breadcrumb,
            'model_used' => $res['model_used'] ?? null,
        ];
    }

    /**
     * Extrait 0, 1 ou plusieurs ISBN-13 depuis une photo via book-scraper (100 % local, sans IA).
     *
     * @return array{count: int, isbns: array<int, array{isbn_13: string, raw: string, source: string}>}
     */
    public function extractIsbns(UploadedFile $image): array
    {
        $contents = file_get_contents($image->getRealPath());
        if ($contents === false) {
            throw new RuntimeException('Impossible de lire le fichier image envoyé.');
        }

        $filename = $image->getClientOriginalName() ?: 'scan.jpg';

        $resp = $this->client(40)
            ->attach('image', $contents, $filename)
            ->post($this->baseUrl().'/extract-isbn');

        if (! $resp->successful()) {
            throw new RuntimeException($this->extractErrorMessage($resp, 'Erreur lors de la détection ISBN'));
        }

        return [
            'count' => (int) ($resp->json('count') ?? 0),
            'isbns' => (array) ($resp->json('isbns') ?? []),
            'ocr_text' => (string) ($resp->json('ocr_text') ?? ''),
            'ocr_lines' => (array) ($resp->json('ocr_lines') ?? []),
        ];
    }

    private function baseUrl(): string
    {
        return rtrim((string) config('services.book_scraper.url', 'http://book-scraper:8000'), '/');
    }

    private function client(int $timeoutSeconds): PendingRequest
    {
        $req = Http::timeout($timeoutSeconds)->acceptJson();
        $token = (string) config('services.book_scraper.token', '');
        if ($token !== '') {
            $req = $req->withHeaders(['X-Scraper-Token' => $token]);
        }

        return $req;
    }

    private function extractErrorMessage($resp, string $fallback): string
    {
        $detail = $resp->json('detail') ?? $resp->json('message');
        if (is_string($detail) && $detail !== '') {
            return $detail;
        }

        return "{$fallback} (HTTP {$resp->status()})";
    }
}
