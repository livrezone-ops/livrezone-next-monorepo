<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\Laravel\Facades\Image;

class ImageUploadService
{
    /**
     * Traite et sauvegarde une image de couverture.
     *
     * @return string Chemin relatif de l'image stockée
     */
    public function storeCover(UploadedFile $file): string
    {
        return $this->storeImage($file, 'covers/users', 800);
    }

    /**
     * Télécharge une image depuis une URL publique (ex. résultat scraper sur /annonces/create)
     * et la stocke comme couverture utilisateur dans `covers/users/*.webp` (aucun impact sur `books`).
     */
    public function storeCoverFromUrl(string $imageUrl): ?string
    {
        $cleanUrl = trim($imageUrl);
        if (! $this->isSafePublicUrl($cleanUrl)) {
            return null;
        }

        try {
            $resp = Http::timeout(15)
                ->withHeaders([
                    'User-Agent' => 'LivrezoneListingCover/1.0 (+https://livrezone.com)',
                    'Accept' => 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                ])
                ->get($cleanUrl);

            if (! $resp->successful()) {
                Log::warning('ImageUploadService::storeCoverFromUrl HTTP '.$resp->status(), ['url' => $cleanUrl]);

                return null;
            }

            $body = $resp->body();
            if (strlen($body) < 1500 || strlen($body) > 8 * 1024 * 1024) {
                return null;
            }

            $image = Image::decode($body);
            if ($image->width() < 80 || $image->height() < 80) {
                return null;
            }

            $image->scaleDown(width: 800);
            $encoded = $image->encode(new WebpEncoder(quality: 82));

            $filename = 'covers/users/'.Str::random(20).'.webp';
            Storage::disk('public')->put($filename, (string) $encoded);

            return $filename;
        } catch (\Throwable $e) {
            Log::warning('ImageUploadService::storeCoverFromUrl: '.$e->getMessage(), ['url' => $cleanUrl]);

            return null;
        }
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

    /**
     * Traite et sauvegarde une image dans un dossier spécifique avec des dimensions optionnelles.
     *
     * @param  string  $folder  Le dossier de destination (ex: 'profiles/logos')
     * @param  int|null  $width  Largeur de l'image (optionnel)
     * @param  int|null  $height  Hauteur de l'image (optionnel)
     * @param  int  $quality  Qualité WebP
     * @return string Chemin relatif de l'image stockée
     */
    public function storeImage(UploadedFile $file, string $folder, ?int $width = null, ?int $height = null, int $quality = 82): string
    {
        $filename = $folder.'/'.Str::random(20).'.webp';

        $image = Image::decode($file->getRealPath());

        if ($width && $height) {
            $image->cover($width, $height);
        } elseif ($width) {
            $image->scaleDown(width: $width);
        } elseif ($height) {
            $image->scaleDown(height: $height);
        }

        $encoded = $image->encode(new WebpEncoder(quality: $quality));

        Storage::disk('public')->put($filename, (string) $encoded);

        return $filename;
    }
}
