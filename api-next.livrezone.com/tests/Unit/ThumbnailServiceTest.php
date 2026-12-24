<?php

namespace Tests\Unit;

use App\Models\Listing;
use App\Services\ThumbnailService;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class ThumbnailServiceTest extends TestCase
{
    public function test_ensure_thumbnails_exist_handles_user_uploaded_covers_without_trait_constant_error(): void
    {
        Log::shouldReceive('warning')->never();

        $paths = [
            'covers/users/example.webp',
            'book-covers/user-uploads/legacy.jpg',
        ];

        foreach ($paths as $path) {
            ThumbnailService::ensureThumbnailsExist($path);
            $this->assertTrue(Listing::isUserUploadedCover($path));
        }
    }

    public function test_ensure_thumbnails_exist_handles_empty_external_and_missing_catalogue_paths_without_warning(): void
    {
        config()->set(
            'filesystems.disks.book_covers_public.root',
            sys_get_temp_dir().'/lz-test-nonexistent-covers/originals'
        );

        Log::shouldReceive('warning')->never();

        foreach ([null, '', 'https://example.com/cover.jpg', 'originals/missing-book.jpg', 'missing-book.jpg'] as $path) {
            ThumbnailService::ensureThumbnailsExist($path);
        }

        $this->assertFalse(Listing::isUserUploadedCover(null));
        $this->assertFalse(Listing::isUserUploadedCover(''));
        $this->assertFalse(Listing::isUserUploadedCover('missing-book.jpg'));
    }
}
