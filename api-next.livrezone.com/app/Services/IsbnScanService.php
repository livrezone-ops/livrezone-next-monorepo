<?php

namespace App\Services;

use App\Models\Book;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;

class IsbnScanService
{
    private const MAX_ISBNS_PER_PHOTO = 20;

    private const MAX_FUZZY_MATCHES = 5;

    public function __construct(
        protected BookScraperClientService $scraperClient
    ) {}

    /**
     * Scanne une photo (1 ou plusieurs livres) via book-scraper (100 % sans IA) :
     *   1. Si des ISBN-13 valides sont lus (barcode / OCR) → recherche exacte base locale puis lookup externe.
     *   2. Si aucun ISBN n'est lisible → fallback recherche textuelle floue (même principe que livrezone_ocr.py)
     *      sur les lignes OCR extraites par Tesseract contre le catalogue Meilisearch.
     *
     * @return array{count: int, is_bulk: bool, items: array<int, array<string, mixed>>}
     */
    public function scanAndResolve(UploadedFile $image): array
    {
        $extracted = $this->scraperClient->extractIsbns($image);
        $detected = array_slice($extracted['isbns'], 0, self::MAX_ISBNS_PER_PHOTO);
        $ocrLines = array_values(array_filter(array_map('trim', (array) ($extracted['ocr_lines'] ?? []))));
        $ocrText = trim((string) ($extracted['ocr_text'] ?? ''));

        $items = [];
        foreach ($detected as $entry) {
            $isbn13 = (string) ($entry['isbn_13'] ?? '');
            if ($isbn13 === '') {
                continue;
            }

            $items[] = $this->resolveIsbn($isbn13, (string) ($entry['source'] ?? 'barcode'));
        }

        // Repli non-IA (inspiré de smart_fuzzy_search de livrezone_ocr.py) quand aucun ISBN n'est lisible
        $fallbackMatches = [];
        if (empty($items) && (! empty($ocrLines) || $ocrText !== '')) {
            $fallbackMatches = $this->fuzzySearchFromOcr($ocrLines, $ocrText);
            $items = $fallbackMatches;
        }

        Log::info('Scan photo ISBN', [
            'image_bytes' => $image->getSize(),
            'mime' => $image->getMimeType(),
            'detected_count' => count($detected),
            'detected' => $detected,
            'ocr_lines' => array_slice($ocrLines, 0, 8),
            'fuzzy_matches_count' => count($fallbackMatches),
        ]);

        $count = count($items);

        return [
            'count' => $count,
            'is_bulk' => $count > 1,
            'items' => $items,
        ];
    }

    /**
     * Repli recherche floue sans IA : score pondéré sur titre (60), auteur (20), éditeur (10).
     *
     * @param  array<int, string>  $ocrLines
     * @return array<int, array<string, mixed>>
     */
    private function fuzzySearchFromOcr(array $ocrLines, string $ocrText): array
    {
        $query = $this->buildSearchQuery($ocrLines, $ocrText);
        if ($query === '') {
            return [];
        }

        try {
            $candidates = Book::search($query)->take(20)->get();
        } catch (\Throwable $e) {
            Log::warning('Meilisearch fuzzy fallback indisponible : '.$e->getMessage());

            return [];
        }

        if ($candidates->isEmpty()) {
            return [];
        }

        $haystack = mb_strtolower($ocrText !== '' ? $ocrText : implode(' ', $ocrLines));
        $scored = [];

        foreach ($candidates as $book) {
            $score = $this->computeFuzzyScore($book, $haystack);
            if ($score >= 55.0) {
                $scored[] = ['score' => $score, 'book' => $book];
            }
        }

        usort($scored, fn ($a, $b) => $b['score'] <=> $a['score']);

        $items = [];
        foreach (array_slice($scored, 0, self::MAX_FUZZY_MATCHES) as $entry) {
            $items[] = $this->formatCatalogBook($entry['book'], 'ocr_text');
        }

        return $items;
    }

    /**
     * @param  array<int, string>  $ocrLines
     */
    private function buildSearchQuery(array $ocrLines, string $ocrText): string
    {
        $source = ! empty($ocrLines) ? implode(' ', array_slice($ocrLines, 0, 5)) : $ocrText;
        $words = preg_split('/\s+/u', trim($source)) ?: [];
        $kept = [];
        foreach ($words as $w) {
            $clean = trim($w, ".,;:!?\"'()[]{}|-–—_/\\");
            if (mb_strlen($clean) > 3 && ! ctype_digit($clean)) {
                $kept[] = $clean;
            }
            if (count($kept) >= 8) {
                break;
            }
        }

        return implode(' ', $kept);
    }

    /**
     * Score inspiré de compute_combined_score() de livrezone_ocr.py (sans IA).
     */
    private function computeFuzzyScore(Book $book, string $haystack): float
    {
        $weight = 0.0;
        $score = 0.0;

        $titleScore = $this->tokenOverlapScore((string) $book->title, $haystack);
        if ($titleScore >= 0) {
            $score += $titleScore * 60.0;
            $weight += 60.0;
        }

        $authors = is_array($book->authors) ? implode(' ', $book->authors) : (string) ($book->authors ?? '');
        $authorScore = $this->tokenOverlapScore($authors, $haystack);
        if ($authorScore >= 0) {
            $score += $authorScore * 20.0;
            $weight += 20.0;
        }

        $publisherScore = $this->tokenOverlapScore((string) ($book->publisher ?? ''), $haystack);
        if ($publisherScore >= 0) {
            $score += $publisherScore * 10.0;
            $weight += 10.0;
        }

        return $weight > 0 ? ($score / $weight) : 0.0;
    }

    /**
     * Pourcentage de mots significatifs (> 2 lettres) du champ présents (ou proches) dans le texte OCR.
     */
    private function tokenOverlapScore(string $field, string $haystack): float
    {
        $field = mb_strtolower(trim($field));
        if ($field === '') {
            return -1.0;
        }

        $tokens = array_values(array_filter(
            preg_split('/[^\p{L}\p{N}]+/u', $field) ?: [],
            fn ($t) => mb_strlen($t) > 2
        ));
        if (empty($tokens)) {
            return -1.0;
        }

        $matched = 0;
        foreach ($tokens as $tok) {
            if (mb_strpos($haystack, $tok) !== false) {
                $matched++;
            }
        }

        return ($matched / count($tokens)) * 100.0;
    }

    /**
     * @return array<string, mixed>
     */
    private function resolveIsbn(string $isbn13, string $source): array
    {
        $book = Book::where('isbn_13', $isbn13)->first();

        if ($book) {
            return $this->formatCatalogBook($book, $source);
        }

        try {
            $result = $this->scraperClient->lookup($isbn13, null, null, true);
        } catch (\Throwable $e) {
            Log::warning("Lookup ISBN échoué pour {$isbn13} : ".$e->getMessage());
            $result = ['found' => false, 'metadata' => [], 'covers' => []];
        }

        $meta = $result['metadata'] ?? [];
        $title = trim((string) ($meta['title'] ?? ''));
        $subtitle = trim((string) ($meta['subtitle'] ?? ''));
        $fullTitle = $title !== '' && $subtitle !== '' ? "{$title} : {$subtitle}" : $title;
        $authors = array_values(array_filter(array_map('trim', (array) ($meta['authors'] ?? []))));
        $bestCoverUrl = $result['covers'][0]['url'] ?? null;

        return [
            'isbn_13' => $isbn13,
            'detect_source' => $source,
            'found' => (bool) ($result['found'] ?? false),
            'origin' => ($result['found'] ?? false) ? 'external' : 'not_found',
            'book_id' => null,
            'title' => $fullTitle !== '' ? $fullTitle : null,
            'author' => ! empty($authors) ? implode(', ', $authors) : null,
            'publisher' => $meta['publisher'] ?? null,
            'description' => $meta['description'] ?? null,
            'language_id' => $meta['language_id'] ?? null,
            'category_id' => null,
            'level_id' => null,
            'subject_id' => null,
            'cover_url' => $bestCoverUrl,
            'cover_source_url' => $bestCoverUrl,
            'indicative_price' => isset($meta['indicative_price']) ? (float) $meta['indicative_price'] : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function formatCatalogBook(Book $book, string $source): array
    {
        $authors = is_array($book->authors)
            ? implode(', ', array_filter(array_map('trim', $book->authors)))
            : (string) ($book->authors ?? '');

        return [
            'isbn_13' => $book->isbn_13,
            'detect_source' => $source,
            'found' => true,
            'origin' => 'catalogue',
            'book_id' => $book->id,
            'title' => $book->title,
            'author' => $authors !== '' ? $authors : null,
            'publisher' => $book->publisher,
            'description' => $book->description,
            'language_id' => $book->language_id,
            'category_id' => $book->default_category_id,
            'level_id' => $book->default_level_id,
            'subject_id' => $book->default_subject_id,
            'cover_url' => $book->cover_url,
            'cover_source_url' => null,
            'indicative_price' => $book->indicative_price !== null ? (float) $book->indicative_price : null,
        ];
    }
}
