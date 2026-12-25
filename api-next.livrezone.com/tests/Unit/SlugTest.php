<?php

namespace Tests\Unit;

use App\Models\Book;
use App\Support\Slug;
use Carbon\Carbon;
use Tests\TestCase;

class SlugTest extends TestCase
{
    public function test_title_preserves_arabic_and_normalizes_french(): void
    {
        $this->assertSame(
            'مجلدات-تاريخ-كاس-العالم-لكرة-القدم',
            Slug::title('مجلدات تاريخ كأس العالم لكرة القدم')
        );
        $this->assertSame(
            'l-etranger-edition-2026',
            Slug::title("L'Étranger — édition 2026 !")
        );
        $this->assertSame('', Slug::title('!!!'));
        $this->assertFalse(str_ends_with(Slug::title(str_repeat('a ', 40), 10), '-'));
    }

    public function test_listing_slug_encodes_arabic_and_omits_empty_trailing_hyphen(): void
    {
        $this->assertSame(
            '372-livre-'.rawurlencode('مجلدات-تاريخ-كاس-العالم-لكرة-القدم'),
            Slug::listing(372, null, 'مجلدات تاريخ كأس العالم لكرة القدم', true)
        );
        $this->assertSame('373-9782253051206-samarcande', Slug::listing(373, '9782253051206', 'Samarcande', true));
        $this->assertSame('99-livre', Slug::listing(99, null, '---', true));
    }

    public function test_book_cover_url_appends_version_from_last_verified_at(): void
    {
        config()->set('livrezone.book_covers_url', 'https://api-next.livrezone.com/book-cover-proxy');

        $ts = Carbon::createFromTimestamp(1735080000);
        $book = new Book([
            'cover_path' => '9782917897751.webp',
            'last_verified_at' => $ts,
        ]);

        $this->assertSame(
            'https://api-next.livrezone.com/book-cover-proxy/9782917897751.webp?v=1735080000',
            $book->cover_url
        );
        $this->assertSame(
            'https://api-next.livrezone.com/book-cover-proxy/thumbnails/160/9782917897751.webp?v=1735080000',
            $book->cover_thumbnail_url
        );

        $unversioned = new Book(['cover_path' => '9782917897751.webp']);
        $this->assertSame(
            'https://api-next.livrezone.com/book-cover-proxy/9782917897751.webp',
            $unversioned->cover_url
        );
    }
}
