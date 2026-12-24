<?php

namespace Tests\Unit;

use App\Services\BookAutocompleteService;
use App\Services\ReferenceFilterService;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Http\Request;
use Laravel\Scout\Builder;
use Laravel\Scout\EngineManager;
use Laravel\Scout\Engines\Engine;
use Mockery;
use Tests\TestCase;

class BookAutocompleteServiceTest extends TestCase
{
    private ?Builder $capturedBuilder = null;

    protected function setUp(): void
    {
        parent::setUp();

        $this->capturedBuilder = null;

        $test = $this;
        $engine = Mockery::mock(Engine::class)->makePartial();
        $engine->shouldReceive('get')->andReturnUsing(function (Builder $builder) use ($test) {
            $test->capturedBuilder = $builder;

            return new EloquentCollection;
        });

        config(['scout.driver' => 'meilisearch']);
        app(EngineManager::class)->extend('meilisearch', fn () => $engine);
    }

    private function runSuggest(string $query): ?Builder
    {
        $this->capturedBuilder = null;
        $service = new BookAutocompleteService(new ReferenceFilterService);
        $service->suggest(Request::create('/api/books/autocomplete', 'GET', ['q' => $query]));

        return $this->capturedBuilder;
    }

    public function test_complete_isbn13_uses_exact_filter_and_strips_separators(): void
    {
        $builder = $this->runSuggest('978-2-09-188428-8');

        $this->assertNotNull($builder);
        $this->assertSame('', $builder->query);
        $this->assertSame([['field' => 'isbn_13', 'operator' => '=', 'value' => '9782091884288']], $builder->wheres);
        $this->assertSame([], $builder->options);
    }

    public function test_valid_isbn10_converts_to_exact_isbn13_filter(): void
    {
        $builder = $this->runSuggest('2-09-188028-0');

        $this->assertNotNull($builder);
        $this->assertSame('', $builder->query);
        $this->assertSame([['field' => 'isbn_13', 'operator' => '=', 'value' => '9782091880280']], $builder->wheres);
        $this->assertSame([], $builder->options);
    }

    public function test_partial_isbn_prefix_searches_only_isbn_13_attribute(): void
    {
        $builder = $this->runSuggest('978-2-09-1884');

        $this->assertNotNull($builder);
        $this->assertSame('9782091884', $builder->query);
        $this->assertSame([], $builder->wheres);
        $this->assertSame(['attributesToSearchOn' => ['isbn_13']], $builder->options);
    }

    public function test_partial_isbn10_prefix_prepends_978_and_searches_only_isbn_13(): void
    {
        $builder = $this->runSuggest('2-09-1880');

        $this->assertNotNull($builder);
        $this->assertSame('9782091880', $builder->query);
        $this->assertSame([], $builder->wheres);
        $this->assertSame(['attributesToSearchOn' => ['isbn_13']], $builder->options);
    }

    public function test_text_and_short_numeric_titles_keep_standard_search(): void
    {
        $numericTitleBuilder = $this->runSuggest('1984');
        $this->assertNotNull($numericTitleBuilder);
        $this->assertSame('1984', $numericTitleBuilder->query);
        $this->assertSame([], $numericTitleBuilder->wheres);
        $this->assertSame([], $numericTitleBuilder->options);

        $textBuilder = $this->runSuggest('Le faucon déniché');
        $this->assertNotNull($textBuilder);
        $this->assertSame('Le faucon déniché', $textBuilder->query);
        $this->assertSame([], $textBuilder->wheres);
        $this->assertSame([], $textBuilder->options);
    }
}
