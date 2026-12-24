<?php

namespace App\Console\Commands;

use App\Models\Listing;
use App\Models\ListingImage;
use App\Models\Order;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

class CleanupOrphanCovers extends Command
{
    protected $signature = 'covers:cleanup-orphans
                            {--dry-run : Affiche les fichiers orphelins sans les supprimer}
                            {--min-age-hours=24 : Ignore les fichiers modifiés il y a moins de N heures (sécurité upload en cours)}';

    protected $description = 'Supprime les images utilisateurs orphelines sur le disque public (absentes de listings, listing_images et orders).';

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $minAgeHours = max(0, (int) $this->option('min-age-hours'));
        $cutoffTimestamp = time() - ($minAgeHours * 3600);

        $disk = Storage::disk('public');

        // Toutes les références actives (y compris annonces deleted/archived/sold :
        // on ne supprime jamais un fichier encore référencé en base).
        $referenced = [];
        foreach (Listing::whereNotNull('cover_path')->where('cover_path', '!=', '')->pluck('cover_path') as $path) {
            $referenced[trim((string) $path)] = true;
        }
        foreach (ListingImage::whereNotNull('path')->where('path', '!=', '')->pluck('path') as $path) {
            $referenced[trim((string) $path)] = true;
        }
        foreach (Order::whereNotNull('cover_path')->where('cover_path', '!=', '')->pluck('cover_path') as $path) {
            $referenced[trim((string) $path)] = true;
        }

        $totalScanned = 0;
        $totalSkippedRecent = 0;
        $orphans = [];
        $orphanBytes = 0;

        foreach (Listing::USER_COVER_DIRS as $dir) {
            if (! $disk->exists($dir)) {
                continue;
            }

            foreach ($disk->files($dir) as $file) {
                $totalScanned++;

                if (isset($referenced[$file])) {
                    continue;
                }

                $lastModified = $disk->lastModified($file);
                if ($minAgeHours > 0 && $lastModified > $cutoffTimestamp) {
                    $totalSkippedRecent++;

                    continue;
                }

                $size = $disk->size($file);
                $orphans[] = [
                    'path' => $file,
                    'size' => $size,
                    'modified' => date('Y-m-d H:i:s', $lastModified),
                ];
                $orphanBytes += $size;
            }
        }

        $this->info("Fichiers scannés : {$totalScanned} | Références DB : ".count($referenced)." | Ignorés (récents < {$minAgeHours}h) : {$totalSkippedRecent}");

        if (empty($orphans)) {
            $this->info('Aucun fichier orphelin trouvé.');

            return self::SUCCESS;
        }

        $totalKb = round($orphanBytes / 1024, 1);
        $this->line(sprintf('Fichiers orphelins trouvés : %d (%.1f Ko)', count($orphans), $totalKb));

        foreach ($orphans as $item) {
            $this->line(sprintf('  - %s (%.1f Ko, %s)', $item['path'], $item['size'] / 1024, $item['modified']));
        }

        if ($dryRun) {
            $this->warn('Mode --dry-run : aucun fichier supprimé.');

            return self::SUCCESS;
        }

        $deleted = 0;
        foreach ($orphans as $item) {
            if ($disk->delete($item['path'])) {
                $deleted++;
            }
        }

        $this->info(sprintf('Nettoyage terminé : %d/%d fichier(s) supprimé(s) (%.1f Ko libérés).', $deleted, count($orphans), $totalKb));

        return self::SUCCESS;
    }
}
