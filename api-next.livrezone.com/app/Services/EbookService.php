<?php

namespace App\Services;

use App\Models\Ebook;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\Laravel\Facades\Image;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

class EbookService
{
    public const DEFAULT_LICENSE = 'Domaine public — Libre de droit';

    private const COVER_EXTENSIONS = ['webp', 'jpg', 'jpeg', 'png'];

    public function __construct(
        private readonly ImageUploadService $imageUploadService,
    ) {}

    public function ebooksDirectory(): string
    {
        $dir = storage_path('app/ebooks');
        if (! is_dir($dir)) {
            mkdir($dir, 0775, true);
        }

        return $dir;
    }

    /**
     * Résout et valide qu'un chemin relatif d'ebook reste strictement dans storage/app/ebooks.
     */
    public function resolvePdfPath(string $relativePath): ?string
    {
        $clean = ltrim(str_replace('\\', '/', $relativePath), '/');
        if ($clean === '' || str_contains($clean, '..')) {
            return null;
        }

        $base = realpath($this->ebooksDirectory());
        if ($base === false) {
            return null;
        }

        $candidate = realpath($base.DIRECTORY_SEPARATOR.$clean);
        if ($candidate === false || ! is_file($candidate)) {
            return null;
        }

        if (! str_starts_with($candidate, $base.DIRECTORY_SEPARATOR)) {
            return null;
        }

        return $candidate;
    }

    /**
     * Scanne récursivement storage/app/ebooks pour détecter les PDF et couvertures associées.
     *
     * @return array{scanned_files:int, created:int, updated:int, covers_imported:int, missing_files:int, ebooks:array}
     */
    public function scanDirectory(): array
    {
        $baseDir = $this->ebooksDirectory();
        $realBase = realpath($baseDir) ?: $baseDir;

        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($realBase, RecursiveDirectoryIterator::SKIP_DOTS),
        );

        $created = 0;
        $updated = 0;
        $coversImported = 0;
        $scannedFiles = 0;
        $foundPaths = [];

        foreach ($iterator as $fileInfo) {
            if (! $fileInfo->isFile()) {
                continue;
            }
            if (strtolower($fileInfo->getExtension()) !== 'pdf') {
                continue;
            }

            $fullPath = $fileInfo->getRealPath();
            if ($fullPath === false || ! str_starts_with($fullPath, $realBase.DIRECTORY_SEPARATOR)) {
                continue;
            }

            $scannedFiles++;
            $relativePath = ltrim(str_replace('\\', '/', substr($fullPath, strlen($realBase))), '/');
            $foundPaths[] = $relativePath;

            $fileSize = (int) filesize($fullPath);
            $fileHash = hash_file('sha256', $fullPath) ?: null;
            $existing = Ebook::where('file_path', $relativePath)->first();

            if ($existing) {
                $dirty = false;
                if ($existing->file_size !== $fileSize || $existing->file_hash !== $fileHash) {
                    $meta = $this->extractPdfMeta($fullPath, $fileInfo->getFilename());
                    $existing->file_size = $fileSize;
                    $existing->file_hash = $fileHash;
                    if (! $existing->page_count && $meta['page_count']) {
                        $existing->page_count = $meta['page_count'];
                    }
                    $dirty = true;
                }

                if (! $existing->cover_path) {
                    $companionCover = $this->findCompanionCover($fullPath, $realBase);
                    if ($companionCover) {
                        $existing->cover_path = $this->storeCoverFromLocalFile($companionCover);
                        $coversImported++;
                        $dirty = true;
                    }
                }

                if ($dirty) {
                    $existing->save();
                    $updated++;
                }

                continue;
            }

            $meta = $this->extractPdfMeta($fullPath, $fileInfo->getFilename());
            $coverPath = null;
            $companionCover = $this->findCompanionCover($fullPath, $realBase);
            if ($companionCover) {
                $coverPath = $this->storeCoverFromLocalFile($companionCover);
                if ($coverPath) {
                    $coversImported++;
                }
            }

            $title = $meta['title'];
            $author = $meta['author'];
            $categoryCode = $this->inferCategoryFromPath($relativePath);

            Ebook::create([
                'slug' => $this->generateUniqueSlug($title),
                'title' => $title,
                'author' => $author,
                'description' => $this->defaultDescription($title, $author),
                'category_code' => $categoryCode,
                'language' => $this->inferLanguage($relativePath, $title),
                'license' => self::DEFAULT_LICENSE,
                'file_path' => $relativePath,
                'file_name' => $fileInfo->getFilename(),
                'file_size' => $fileSize,
                'file_hash' => $fileHash,
                'page_count' => $meta['page_count'],
                'cover_path' => $coverPath,
                'is_published' => true,
                'published_at' => now(),
            ]);

            $created++;
        }

        $missingFiles = Ebook::query()
            ->when(count($foundPaths) > 0, fn ($q) => $q->whereNotIn('file_path', $foundPaths))
            ->count();

        return [
            'scanned_files' => $scannedFiles,
            'created' => $created,
            'updated' => $updated,
            'covers_imported' => $coversImported,
            'missing_files' => $missingFiles,
            'ebooks' => Ebook::orderByDesc('created_at')->get()->map(fn (Ebook $e) => $this->serialize($e, true))->all(),
        ];
    }

    /**
     * Import direct d'un PDF depuis l'interface admin (+ couverture optionnelle).
     */
    public function storeUploadedPdf(UploadedFile $pdf, ?UploadedFile $cover, array $attributes): Ebook
    {
        $baseDir = $this->ebooksDirectory();
        $originalName = $pdf->getClientOriginalName() ?: 'ebook.pdf';
        $stem = Str::slug(pathinfo($originalName, PATHINFO_FILENAME)) ?: 'ebook';
        $fileName = $stem.'-'.Str::lower(Str::random(5)).'.pdf';

        $pdf->move($baseDir, $fileName);
        $fullPath = $baseDir.DIRECTORY_SEPARATOR.$fileName;

        $meta = $this->extractPdfMeta($fullPath, $originalName);
        $title = trim((string) ($attributes['title'] ?? '')) ?: $meta['title'];
        $author = trim((string) ($attributes['author'] ?? '')) ?: $meta['author'];

        $coverPath = null;
        if ($cover) {
            $coverPath = $this->imageUploadService->storeImage($cover, 'ebooks/covers', 800);
        }

        $isPublished = array_key_exists('is_published', $attributes) ? (bool) $attributes['is_published'] : true;

        return Ebook::create([
            'slug' => $this->generateUniqueSlug($title),
            'title' => $title,
            'author' => $author,
            'description' => trim((string) ($attributes['description'] ?? '')) ?: $this->defaultDescription($title, $author),
            'category_code' => $attributes['category_code'] ?? null,
            'language' => $attributes['language'] ?? $this->inferLanguage($fileName, $title),
            'license' => trim((string) ($attributes['license'] ?? '')) ?: self::DEFAULT_LICENSE,
            'file_path' => $fileName,
            'file_name' => $fileName,
            'file_size' => (int) filesize($fullPath),
            'file_hash' => hash_file('sha256', $fullPath) ?: null,
            'page_count' => $meta['page_count'],
            'cover_path' => $coverPath,
            'is_published' => $isPublished,
            'published_at' => $isPublished ? now() : null,
        ]);
    }

    public function updateEbook(Ebook $ebook, array $data): Ebook
    {
        $updates = [];

        foreach (['title', 'author', 'description', 'category_code', 'language', 'license'] as $field) {
            if (array_key_exists($field, $data)) {
                $updates[$field] = is_string($data[$field]) ? trim($data[$field]) : $data[$field];
            }
        }

        if (isset($updates['title']) && $updates['title'] !== '' && $updates['title'] !== $ebook->title) {
            if (! empty($data['slug'])) {
                $updates['slug'] = $this->generateUniqueSlug((string) $data['slug'], $ebook->id);
            }
        } elseif (! empty($data['slug']) && $data['slug'] !== $ebook->slug) {
            $updates['slug'] = $this->generateUniqueSlug((string) $data['slug'], $ebook->id);
        }

        if (array_key_exists('page_count', $data)) {
            $updates['page_count'] = $data['page_count'] ? (int) $data['page_count'] : null;
        }

        if (array_key_exists('is_published', $data)) {
            $published = (bool) $data['is_published'];
            $updates['is_published'] = $published;
            if ($published && ! $ebook->published_at) {
                $updates['published_at'] = now();
            }
        }

        if ($updates !== []) {
            $ebook->update($updates);
        }

        return $ebook->fresh();
    }

    public function updateCoverFromUpload(Ebook $ebook, UploadedFile $file): Ebook
    {
        $oldCover = $ebook->cover_path;
        $newCover = $this->imageUploadService->storeImage($file, 'ebooks/covers', 800);

        $ebook->update(['cover_path' => $newCover]);

        if ($oldCover && Storage::disk('public')->exists($oldCover)) {
            Storage::disk('public')->delete($oldCover);
        }

        return $ebook->fresh();
    }

    public function deleteEbook(Ebook $ebook, bool $deletePdfFile = false): void
    {
        if ($ebook->cover_path && Storage::disk('public')->exists($ebook->cover_path)) {
            Storage::disk('public')->delete($ebook->cover_path);
        }

        if ($deletePdfFile) {
            $pdfPath = $this->resolvePdfPath($ebook->file_path);
            if ($pdfPath && is_file($pdfPath)) {
                @unlink($pdfPath);
            }
        }

        $ebook->delete();
    }

    public function listPublic(array $filters): array
    {
        $perPage = min(max((int) ($filters['limit'] ?? 24), 1), 60);
        $query = Ebook::published();

        if (! empty($filters['search'])) {
            $term = trim((string) $filters['search']);
            $query->where(function ($q) use ($term) {
                $q->where('title', 'like', "%{$term}%")
                    ->orWhere('author', 'like', "%{$term}%")
                    ->orWhere('description', 'like', "%{$term}%");
            });
        }

        if (! empty($filters['category'])) {
            $query->where('category_code', $filters['category']);
        }

        if (! empty($filters['language'])) {
            $query->where('language', $filters['language']);
        }

        $sort = $filters['sort'] ?? 'latest';
        match ($sort) {
            'popular' => $query->orderByDesc('downloads_count')->orderByDesc('id'),
            'title' => $query->orderBy('title'),
            default => $query->orderByDesc('published_at')->orderByDesc('id'),
        };

        $paginator = $query->paginate($perPage);

        return [
            'data' => collect($paginator->items())->map(fn (Ebook $e) => $this->serialize($e, false))->all(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ];
    }

    public function listAdmin(array $filters): array
    {
        $query = Ebook::query();

        if (! empty($filters['search'])) {
            $term = trim((string) $filters['search']);
            $query->where(function ($q) use ($term) {
                $q->where('title', 'like', "%{$term}%")
                    ->orWhere('author', 'like', "%{$term}%")
                    ->orWhere('file_path', 'like', "%{$term}%");
            });
        }

        if (($filters['status'] ?? '') === 'published') {
            $query->where('is_published', true);
        } elseif (($filters['status'] ?? '') === 'draft') {
            $query->where('is_published', false);
        } elseif (($filters['status'] ?? '') === 'missing_cover') {
            $query->whereNull('cover_path');
        }

        $items = $query->orderByDesc('created_at')->orderByDesc('id')->get();

        return [
            'data' => $items->map(fn (Ebook $e) => $this->serialize($e, true))->all(),
            'stats' => [
                'total' => Ebook::count(),
                'published' => Ebook::where('is_published', true)->count(),
                'missing_covers' => Ebook::whereNull('cover_path')->count(),
                'total_downloads' => (int) Ebook::sum('downloads_count'),
                'scan_folder' => 'storage/app/ebooks',
            ],
        ];
    }

    public function serialize(Ebook $ebook, bool $isAdmin = false): array
    {
        $payload = [
            'id' => $ebook->id,
            'slug' => $ebook->slug,
            'title' => $ebook->title,
            'author' => $ebook->author,
            'description' => $ebook->description,
            'category_code' => $ebook->category_code,
            'language' => $ebook->language,
            'license' => $ebook->license,
            'file_name' => $ebook->file_name,
            'file_size' => $ebook->file_size,
            'page_count' => $ebook->page_count,
            'cover_path' => $ebook->cover_path,
            'cover_url' => $ebook->coverUrl(),
            'public_url' => $ebook->publicUrl(),
            'download_url' => $ebook->downloadUrl(),
            'downloads_count' => $ebook->downloads_count,
            'is_published' => $ebook->is_published,
            'published_at' => $ebook->published_at?->toIso8601String(),
            'created_at' => $ebook->created_at?->toIso8601String(),
        ];

        if ($isAdmin) {
            $payload['file_path'] = $ebook->file_path;
            $payload['file_exists'] = $this->resolvePdfPath($ebook->file_path) !== null;
        }

        return $payload;
    }

    private function generateUniqueSlug(string $source, ?int $ignoreId = null): string
    {
        $base = Str::slug($source);
        if ($base === '') {
            $base = 'ebook-'.Str::lower(Str::random(6));
        }
        $base = Str::limit($base, 180, '');

        $slug = $base;
        $counter = 2;

        while (
            Ebook::where('slug', $slug)
                ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))
                ->exists()
        ) {
            $slug = "{$base}-{$counter}";
            $counter++;
        }

        return $slug;
    }

    private function findCompanionCover(string $pdfFullPath, string $realBase): ?string
    {
        $dir = dirname($pdfFullPath);
        $stem = pathinfo($pdfFullPath, PATHINFO_FILENAME);

        $candidates = [];
        foreach (self::COVER_EXTENSIONS as $ext) {
            $candidates[] = $dir.DIRECTORY_SEPARATOR.$stem.'.'.$ext;
            $candidates[] = $dir.DIRECTORY_SEPARATOR.$stem.'.'.strtoupper($ext);
            $candidates[] = $dir.DIRECTORY_SEPARATOR.'covers'.DIRECTORY_SEPARATOR.$stem.'.'.$ext;
        }

        foreach ($candidates as $candidate) {
            $resolved = realpath($candidate);
            if ($resolved && is_file($resolved) && str_starts_with($resolved, $realBase.DIRECTORY_SEPARATOR)) {
                return $resolved;
            }
        }

        return null;
    }

    private function storeCoverFromLocalFile(string $imagePath): ?string
    {
        try {
            $image = Image::decode($imagePath);
            $image->scaleDown(width: 800);
            $encoded = $image->encode(new WebpEncoder(quality: 84));
            $filename = 'ebooks/covers/'.Str::random(20).'.webp';
            Storage::disk('public')->put($filename, (string) $encoded);

            return $filename;
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    /**
     * Extraction légère en PHP pur (sans librairie externe ni surcharge RAM)
     * du nombre de pages, titre et auteur depuis les entêtes/pieds du PDF.
     *
     * @return array{title:string, author:?string, page_count:?int}
     */
    private function extractPdfMeta(string $fullPath, string $fileName): array
    {
        $size = (int) filesize($fullPath);
        $chunk = '';

        $fh = @fopen($fullPath, 'rb');
        if ($fh !== false) {
            if ($size <= 2 * 1024 * 1024) {
                $chunk = (string) fread($fh, $size);
            } else {
                // Lit le premier Mo + le dernier Mo (où résident /Info et /Pages dans la majorité des PDF)
                $head = (string) fread($fh, 1024 * 1024);
                fseek($fh, max(0, $size - 1024 * 1024));
                $tail = (string) fread($fh, 1024 * 1024);
                $chunk = $head."\n".$tail;
            }
            fclose($fh);
        }

        $pageCount = null;
        if ($chunk !== '' && preg_match_all('/\/Type\s*\/Pages\b[^>]*\/Count\s+(\d+)/s', $chunk, $matches)) {
            $counts = array_map('intval', $matches[1]);
            $max = max($counts);
            if ($max > 0 && $max < 50000) {
                $pageCount = $max;
            }
        }

        $pdfTitle = $this->extractPdfInfoField($chunk, 'Title');
        $pdfAuthor = $this->extractPdfInfoField($chunk, 'Author');

        $fallback = $this->parseFilename($fileName);
        $title = $this->isUsablePdfText($pdfTitle) ? $pdfTitle : $fallback['title'];
        $author = $this->isUsablePdfText($pdfAuthor) ? $pdfAuthor : $fallback['author'];

        return [
            'title' => Str::limit($title, 200, ''),
            'author' => $author ? Str::limit($author, 150, '') : null,
            'page_count' => $pageCount,
        ];
    }

    private function extractPdfInfoField(string $buffer, string $key): ?string
    {
        if ($buffer === '') {
            return null;
        }
        if (! preg_match('/\/'.$key.'\s*\(((?:\\\\.|[^()])*)\)/s', $buffer, $m)) {
            return null;
        }

        $raw = $m[1];
        $unescaped = preg_replace_callback('/\\\\([nrtbf()\\\\]|[0-7]{1,3})/', function ($esc) {
            return match ($esc[1]) {
                'n' => "\n",
                'r' => "\r",
                't' => "\t",
                'b' => "\x08",
                'f' => "\f",
                '(' => '(',
                ')' => ')',
                '\\' => '\\',
                default => chr(octdec($esc[1])),
            };
        }, $raw);

        if (! is_string($unescaped)) {
            return null;
        }

        if (str_starts_with($unescaped, "\xFE\xFF")) {
            $decoded = @mb_convert_encoding(substr($unescaped, 2), 'UTF-8', 'UTF-16BE');
            $unescaped = is_string($decoded) ? $decoded : '';
        } elseif (! mb_check_encoding($unescaped, 'UTF-8')) {
            $decoded = @mb_convert_encoding($unescaped, 'UTF-8', 'ISO-8859-1');
            $unescaped = is_string($decoded) ? $decoded : '';
        }

        $clean = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $unescaped) ?? '');

        return $clean !== '' ? $clean : null;
    }

    private function isUsablePdfText(?string $value): bool
    {
        if (! $value || mb_strlen($value) < 2) {
            return false;
        }

        $lower = mb_strtolower($value);
        foreach (['untitled', 'microsoft word', 'adobe', 'document', 'unknown', '.pdf', '.doc'] as $noise) {
            if (str_contains($lower, $noise)) {
                return false;
            }
        }

        return true;
    }

    /** @return array{title:string, author:?string} */
    private function parseFilename(string $fileName): array
    {
        $stem = pathinfo($fileName, PATHINFO_FILENAME);
        $normalized = str_replace(['_', '+'], ' ', $stem);
        $normalized = trim(preg_replace('/\s+/', ' ', $normalized) ?? $stem);

        $author = null;
        $title = $normalized;
        if (str_contains($normalized, ' - ')) {
            $parts = explode(' - ', $normalized, 2);
            if (count($parts) === 2 && trim($parts[0]) !== '' && trim($parts[1]) !== '') {
                $title = trim($parts[0]);
                $author = trim($parts[1]);
            }
        }

        return [
            'title' => $title !== '' ? $title : 'Ebook LivreZone',
            'author' => $author,
        ];
    }

    private function inferCategoryFromPath(string $relativePath): ?string
    {
        $lower = mb_strtolower($relativePath);
        return match (true) {
            str_contains($lower, 'roman') || str_contains($lower, 'litterature') => 'ROMANS',
            str_contains($lower, 'jeunesse') || str_contains($lower, 'enfant') => 'JEUNESSE',
            str_contains($lower, 'scolaire') || str_contains($lower, 'etude') => 'SCOLAIRE',
            str_contains($lower, 'histoire') || str_contains($lower, 'philo') || str_contains($lower, 'essai') => 'SCIENCES_HUMAINES',
            str_contains($lower, 'religion') || str_contains($lower, 'islam') => 'RELIGION',
            default => null,
        };
    }

    private function inferLanguage(string $relativePath, string $title): string
    {
        if (preg_match('/\p{Arabic}/u', $title)) {
            return 'ar';
        }
        $lower = mb_strtolower($relativePath);
        if (str_contains($lower, '/ar/') || str_starts_with($lower, 'ar/')) {
            return 'ar';
        }
        if (str_contains($lower, '/en/') || str_starts_with($lower, 'en/')) {
            return 'en';
        }

        return 'fr';
    }

    private function defaultDescription(string $title, ?string $author): string
    {
        $by = $author ? " de {$author}" : '';

        return "Téléchargez gratuitement l'ebook « {$title} »{$by} au format PDF (œuvre libre de droit / domaine public), mis à disposition sur LivreZone.";
    }
}
