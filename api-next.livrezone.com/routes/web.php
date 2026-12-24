<?php

use App\Http\Controllers\Api\Auth\AuthController;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Route;
use Illuminate\View\Middleware\ShareErrorsFromSession;

// Enregistre /broadcasting/auth et /broadcasting/refresh (requis pour les canaux privés Reverb/Sanctum SPA).
Broadcast::routes(['middleware' => ['auth:sanctum']]);

Route::get('/', function () {
    return view('welcome');
});

// Lien signé de vérification d'email (depuis l'email de confirmation).
Route::get('/email/verify/{id}/{hash}', [AuthController::class, 'verifyEmail'])
    ->name('verification.verify');

Route::get('/book-cover-proxy/{path}', function (string $path) {
    $cleanPath = ltrim($path, '/');

    if (str_contains($cleanPath, '..')) {
        abort(404);
    }

    $publicRoot = config('filesystems.disks.book_covers_public.root');

    // Config absente/invalide : refuser plutôt que construire un chemin avec une
    // racine vide (aucun fichier ne serait servi de toute façon).
    if (! is_string($publicRoot) || $publicRoot === '') {
        abort(404);
    }

    $baseRoot = basename($publicRoot) === 'originals' ? dirname($publicRoot) : $publicRoot;

    if (basename($publicRoot) === 'originals' && ! str_starts_with($cleanPath, 'originals/') && ! str_starts_with($cleanPath, 'thumbnails/')) {
        $cleanPath = 'originals/'.$cleanPath;
    }

    $fullPath = rtrim($baseRoot, '/').'/'.$cleanPath;

    if (! file_exists($fullPath)) {
        $filename = basename($cleanPath);
        $folder = substr(pathinfo($filename, PATHINFO_FILENAME), -2);
        if (! is_numeric($folder)) {
            $folder = '00';
        }

        $dir = dirname($cleanPath);
        if (basename($dir) === (string) $folder) {
            $splitCleanPath = $cleanPath;
        } else {
            $splitCleanPath = ($dir === '.' ? '' : $dir.'/').$folder.'/'.$filename;
        }
        $splitFullPath = rtrim($baseRoot, '/').'/'.$splitCleanPath;

        $fullPath = $splitFullPath;
        $cleanPath = $splitCleanPath;
    }

    if (! file_exists($fullPath) && str_starts_with($cleanPath, 'thumbnails/')) {
        $parts = explode('/', $cleanPath, 3);
        if (count($parts) === 3) {
            $fallbackPath = rtrim($baseRoot, '/').'/originals/'.$parts[2];

            if (file_exists($fallbackPath)) {
                $fullPath = $fallbackPath;
            } else {
                if (str_ends_with($fallbackPath, '.webp')) {
                    $baseNoExt = substr($fallbackPath, 0, -5);
                    foreach (['.jpg', '.jpeg', '.png'] as $ext) {
                        if (file_exists($baseNoExt.$ext)) {
                            $fullPath = $baseNoExt.$ext;
                            break;
                        }
                    }
                }
            }
        }
    }

    if (! file_exists($fullPath)) {
        abort(404);
    }

    // Anti-LFI (défense en profondeur) : le chemin résolu doit rester strictement à
    // l'intérieur du dossier racine des couvertures — bloque tout symlink sortant
    // de l'arborescence, quel que soit le branchage de fallback utilisé ci-dessus.
    $realBase = realpath($baseRoot);
    $realFull = realpath($fullPath);
    if ($realBase === false || $realFull === false || ! str_starts_with($realFull, $realBase.DIRECTORY_SEPARATOR)) {
        abort(404);
    }

    return response()->file($fullPath, [
        'Cache-Control' => 'public, max-age=2592000',
    ]);
})
    // Route statique publique : sans session ni cookies CSRF pour permettre le cache Cloudflare Edge.
    ->withoutMiddleware([
        EncryptCookies::class,
        AddQueuedCookiesToResponse::class,
        StartSession::class,
        ShareErrorsFromSession::class,
        PreventRequestForgery::class,
    ])
    ->where('path', '.*')
    ->name('covers.show');
