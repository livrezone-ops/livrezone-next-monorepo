<?php

namespace App\Services;

use App\Models\Book;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\Laravel\Facades\Image;
use RuntimeException;

/**
 * Gestion des couvertures du catalogue `books` (remplacement depuis PC ou URL,
 * inspection de la qualité/dimensions réelles, régénération des miniatures).
 */
class BookCoverService
{
    private const MAX_REMOTE_BYTES = 8 * 1024 * 1024;

    private const MIN_IMAGE_BYTES = 1200;

    public function __construct(
        protected CloudflareCacheService $cloudflareCache
    ) {}

    /**
     * Retourne les informations techniques de la couverture actuelle sur disque.
     *
     * @return array<string, mixed>
     */
    public function getCoverMetadata(Book $book): array
    {
        $path = trim((string) ($book->cover_path ?? ''));
        if ($path === '') {
            return [
                'exists' => false,
                'filename' => null,
                'width' => null,
                'height' => null,
                'size_bytes' => null,
                'mime_type' => null,
                'source_url' => $book->cover_source_url,
            ];
        }

        $fullPath = ThumbnailService::locateOriginal($path);
        if (! $fullPath || ! is_file($fullPath)) {
            return [
                'exists' => false,
                'filename' => $path,
                'width' => null,
                'height' => null,
                'size_bytes' => null,
                'mime_type' => null,
                'source_url' => $book->cover_source_url,
            ];
        }

        $info = @getimagesize($fullPath);

        return [
            'exists' => true,
            'filename' => basename($fullPath),
            'width' => is_array($info) ? ($info[0] ?? null) : null,
            'height' => is_array($info) ? ($info[1] ?? null) : null,
            'size_bytes' => @filesize($fullPath) ?: null,
            'mime_type' => is_array($info) ? ($info['mime'] ?? null) : null,
            'source_url' => $book->cover_source_url,
        ];
    }

    /**
     * Remplace la couverture d'un livre depuis un fichier uploadé depuis le PC.
     */
    public function replaceFromUpload(Book $book, UploadedFile $file): Book
    {
        $binary = @file_get_contents($file->getRealPath());
        if ($binary === false || strlen($binary) < self::MIN_IMAGE_BYTES) {
            throw new RuntimeException('Fichier image vide ou illisible.');
        }

        return $this->storeCatalogCover($book, $binary, null);
    }

    /**
     * Télécharge une couverture depuis une URL publique et l'enregistre dans le catalogue.
     */
    public function replaceFromUrl(Book $book, string $imageUrl): Book
    {
        $cleanUrl = trim($imageUrl);
        if (! $this->isSafePublicUrl($cleanUrl)) {
            throw new RuntimeException('URL d’image invalide ou non autorisée.');
        }

        $resp = Http::timeout(20)
            ->withHeaders([
                'User-Agent' => 'LivrezoneAdmin/1.0 (+https://livrezone.com)',
                'Accept' => 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
            ])
            ->get($cleanUrl);

        if (! $resp->successful()) {
            throw new RuntimeException("Impossible de télécharger l’image (HTTP {$resp->status()}).");
        }

        $body = $resp->body();
        if (strlen($body) < self::MIN_IMAGE_BYTES || strlen($body) > self::MAX_REMOTE_BYTES) {
            throw new RuntimeException('L’image téléchargée est invalide ou dépasse la taille maximale autorisée (8 Mo).');
        }

        return $this->storeCatalogCover($book, $body, $cleanUrl);
    }

    private function storeCatalogCover(Book $book, string $binary, ?string $sourceUrl): Book
    {
        try {
            $image = Image::decode($binary);
        } catch (\Throwable $e) {
            throw new RuntimeException('Le fichier fourni n’est pas une image valide.');
        }

        if ($image->width() < 40 || $image->height() < 40) {
            throw new RuntimeException('Résolution d’image trop faible (< 40 px).');
        }

        // Conserve la HD (jusqu'à 1200 px de large) sans agrandir les petites images
        $image->scaleDown(width: 1200);
        $encoded = (string) $image->encode(new WebpEncoder(quality: 88));

        $stem = $this->coverStem($book);
        $filename = "{$stem}.webp";
        $shard = ThumbnailService::resolveShard($filename);
        $baseRoot = ThumbnailService::resolveBaseRoot();
        $targetDir = rtrim($baseRoot, '/')."/originals/{$shard}";

        if (! is_dir($targetDir) && ! mkdir($targetDir, 0775, true) && ! is_dir($targetDir)) {
            throw new RuntimeException('Impossible de créer le dossier de stockage des couvertures.');
        }

        $purgedPaths = [$filename];
        if ($book->cover_path) {
            $purgedPaths[] = $book->cover_path;
        }

        // Supprimer les anciennes variantes (.jpg/.jpeg/.png) du même ISBN/livre pour éviter
        // qu'un ancien fichier ne reste prioritaire lors des résolutions suivantes.
        foreach (['jpg', 'jpeg', 'png', 'webp'] as $ext) {
            $oldPath = "{$targetDir}/{$stem}.{$ext}";
            if (is_file($oldPath) && "{$stem}.{$ext}" !== $filename) {
                @unlink($oldPath);
                $purgedPaths[] = "{$stem}.{$ext}";
            }
        }

        if ($book->cover_path && $book->cover_path !== $filename) {
            $prevOriginal = ThumbnailService::locateOriginal($book->cover_path);
            if ($prevOriginal && is_file($prevOriginal) && $prevOriginal !== "{$targetDir}/{$filename}") {
                @unlink($prevOriginal);
            }
        }

        $targetPath = "{$targetDir}/{$filename}";
        // Un fichier existant créé par un autre UID hôte (ex. scraper local) peut être
        // en lecture seule (644) même dans un dossier writable : unlink avant écriture.
        if (is_file($targetPath)) {
            @unlink($targetPath);
        }

        $written = @file_put_contents($targetPath, $encoded);
        if ($written === false) {
            $err = error_get_last()['message'] ?? 'permission refusée';
            throw new RuntimeException("Échec d’écriture de la couverture sur disque : {$err}");
        }
        @chmod($targetPath, 0664);

        Book::withoutSyncingToSearch(function () use ($book, $filename, $sourceUrl) {
            $book->cover_path = $filename;
            $book->cover_source_url = $sourceUrl;
            $book->last_verified_at = now();
            $book->save();
        });

        ThumbnailService::ensureThumbnailsExist($filename, true);

        $fresh = $book->fresh();
        $fresh->syncSearchNow();

        $this->cloudflareCache->purgeBookCovers($purgedPaths);

        return $fresh;
    }

    private function coverStem(Book $book): string
    {
        $isbn = preg_replace('/[^0-9Xx]/', '', (string) ($book->isbn_13 ?? ''));
        if ($isbn !== '') {
            return $isbn;
        }

        return 'book-'.$book->id;
    }

    private function isSafePublicUrl(string $url): bool
    {
        $parts = parse_url($url);
        if (! is_array($parts)) {
            return false;
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower(trim((string) ($parts['host'] ?? '')));
        if (! in_array($scheme, ['http', 'https'], true) || $host === '' || $host === 'localhost') {
            return false;
        }

        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (@gethostbynamel($host) ?: []);
        if ($ips === []) {
            return false;
        }

        foreach ($ips as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                return false;
            }
        }

        return true;
    }
}
