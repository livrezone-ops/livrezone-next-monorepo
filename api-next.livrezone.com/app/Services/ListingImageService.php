<?php

namespace App\Services;

use App\Models\Listing;
use App\Models\ListingImage;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ListingImageService
{
    public function __construct(
        protected ImageUploadService $imageUploadService,
        protected SubscriptionService $subscriptionService
    ) {}

    /**
     * Quota effectif d'images (couverture principale incluse) pour l'action en cours.
     * Les administrateurs peuvent gérer jusqu'au plafond Premium (10) en modération.
     */
    public function maxImagesFor(User $actor, ?Listing $listing = null): int
    {
        $owner = $listing?->user ?? $actor;
        $ownerProfile = $owner->profile;
        $ownerMax = $this->subscriptionService->getMaxListingImages($ownerProfile, $owner);

        if ($actor->is_admin) {
            return max($ownerMax, SubscriptionService::MAX_LISTING_IMAGES['premium']);
        }

        return $ownerMax;
    }

    /**
     * Nombre d'images galerie existantes qui seront conservées après suppression.
     *
     * @param  int[]  $removeIds
     */
    public function countKeptImages(?Listing $listing, array $removeIds): int
    {
        if (! $listing) {
            return 0;
        }

        $query = $listing->images();
        if (! empty($removeIds)) {
            $query->whereNotIn('id', $removeIds);
        }

        return $query->count();
    }

    /**
     * Vérifie le quota avant tout upload disque ou écriture DB.
     * Les éditions qui n'ajoutent aucune nouvelle image ne sont jamais bloquées
     * (ex. utilisateur rétrogradé de Premium vers Free qui corrige un titre).
     *
     * @throws ValidationException
     */
    public function assertWithinQuota(
        User $actor,
        ?Listing $listing,
        bool $hasPrimaryCover,
        int $keptExistingCount,
        int $newGalleryCount
    ): void {
        if ($newGalleryCount <= 0) {
            return;
        }

        $max = $this->maxImagesFor($actor, $listing);
        $projectedTotal = ($hasPrimaryCover ? 1 : 0) + $keptExistingCount + $newGalleryCount;

        if ($projectedTotal <= $max) {
            return;
        }

        $message = match ($max) {
            2 => "Votre offre gratuite permet jusqu'à 2 images par annonce. Passez en Premium pour envoyer jusqu'à 10 images (ou Pro : 5 images).",
            5 => "Votre offre Pro permet jusqu'à 5 images par annonce. Passez en Premium pour envoyer jusqu'à 10 images par annonce.",
            default => "Vous ne pouvez pas dépasser {$max} images par annonce.",
        };

        throw ValidationException::withMessages([
            'gallery_images' => $message,
        ]);
    }

    /**
     * Déplace une couverture utilisateur (`listings.cover_path`) vers `listing_images`
     * en première position (sort_order = 0) afin qu'elle devienne la 2e image juste
     * après la couverture officielle du catalogue. Le fichier disque est conservé.
     */
    public function moveCoverToGallery(Listing $listing, string $coverPath): bool
    {
        if (! Listing::isUserUploadedCover($coverPath)) {
            return false;
        }

        if ($listing->images()->where('path', $coverPath)->exists()) {
            return false;
        }

        $listing->images()->increment('sort_order');
        $listing->images()->create([
            'path' => $coverPath,
            'sort_order' => 0,
        ]);

        return true;
    }

    /**
     * Supprime les images galerie demandées (strictement scopées à l'annonce),
     * promeut une photo en cover_path si celle-ci est vide, ajoute les nouvelles
     * images WebP et renumérote sort_order proprement.
     *
     * @param  UploadedFile[]  $newGalleryFiles
     * @param  int[]  $removeIds
     */
    public function syncImages(Listing $listing, array $newGalleryFiles, array $removeIds = []): void
    {
        if (! empty($removeIds)) {
            // Iteration Eloquent pour déclencher ListingImage::deleting (suppression disque).
            $toDelete = $listing->images()->whereIn('id', $removeIds)->get();
            foreach ($toDelete as $image) {
                $image->delete();
            }
        }

        $remaining = $listing->images()->get();

        // Si l'annonce n'a plus de couverture principale, promouvoir la plus ancienne
        // photo galerie conservée (sans supprimer son fichier physique).
        if (trim((string) ($listing->cover_path ?? '')) === ''
            && trim((string) ($listing->cover_source_url ?? '')) === '') {
            if ($remaining->isNotEmpty()) {
                /** @var ListingImage $first */
                $first = $remaining->shift();
                $listing->update(['cover_path' => $first->path]);
                $first->deleteQuietly();
            } elseif (! empty($newGalleryFiles)) {
                $firstFile = array_shift($newGalleryFiles);
                $listing->update(['cover_path' => $this->imageUploadService->storeCover($firstFile)]);
            }
        }

        $order = 0;
        foreach ($remaining as $image) {
            if ($image->sort_order !== $order) {
                $image->update(['sort_order' => $order]);
            }
            $order++;
        }

        foreach ($newGalleryFiles as $file) {
            if (! $file instanceof UploadedFile) {
                continue;
            }
            $path = $this->imageUploadService->storeCover($file);
            $listing->images()->create([
                'path' => $path,
                'sort_order' => $order,
            ]);
            $order++;
        }
    }

    /**
     * Duplique physiquement les images galerie lors d'une republication afin
     * que chaque annonce reste propriétaire de ses fichiers disque.
     */
    public function cloneForRepublish(Listing $source, Listing $target): void
    {
        foreach ($source->images()->get() as $image) {
            try {
                if (! Listing::isUserUploadedCover($image->path)) {
                    continue;
                }
                if (! Storage::disk('public')->exists($image->path)) {
                    continue;
                }
                $ext = pathinfo($image->path, PATHINFO_EXTENSION) ?: 'webp';
                $newPath = 'covers/users/'.Str::random(20).'.'.$ext;
                if (Storage::disk('public')->copy($image->path, $newPath)) {
                    $target->images()->create([
                        'path' => $newPath,
                        'sort_order' => $image->sort_order,
                    ]);
                }
            } catch (\Throwable $e) {
                Log::warning('ListingImageService::cloneForRepublish: '.$e->getMessage(), [
                    'source_listing_id' => $source->id,
                    'image_id' => $image->id,
                ]);
            }
        }
    }
}
