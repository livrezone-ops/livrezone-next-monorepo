<?php

namespace Tests\Unit;

use App\Http\Requests\Api\ListingUpsertRequest;
use App\Support\Isbn;
use Illuminate\Support\Facades\Validator;
use Tests\TestCase;

class IsbnTest extends TestCase
{
    public function test_normalize_to_13_strips_separators_and_converts_isbn10(): void
    {
        $this->assertSame('9789920265980', Isbn::normalizeTo13('978-9920-26-598-0', true));
        $this->assertSame('9789920349963', Isbn::normalizeTo13('978 9920 34 996 3', true));
        $this->assertSame('9782091880280', Isbn::normalizeTo13('2-09-188028-0', true));
        $this->assertSame('9782070368228', Isbn::normalizeTo13('2-07-036822-X', true));
        $this->assertNull(Isbn::normalizeTo13('1234567890', true));
        $this->assertNull(Isbn::normalizeTo13('9771234567890', true));
        $this->assertNull(Isbn::normalizeTo13('', true));
    }

    public function test_resolve_search_query_handles_isbn13_isbn10_and_prefixes(): void
    {
        $this->assertSame(
            ['mode' => 'exact', 'value' => '9789920265980'],
            Isbn::resolveSearchQuery('978-9920-26-598-0')
        );
        $this->assertSame(
            ['mode' => 'exact', 'value' => '9782091880280'],
            Isbn::resolveSearchQuery('2-09-188028-0')
        );
        $this->assertSame(
            ['mode' => 'prefix', 'value' => '9782091884'],
            Isbn::resolveSearchQuery('978-2-09-1884')
        );
        $this->assertSame(
            ['mode' => 'prefix', 'value' => '9782091880'],
            Isbn::resolveSearchQuery('2-09-1880')
        );
        $this->assertSame(
            ['mode' => 'text', 'value' => '1984'],
            Isbn::resolveSearchQuery('1984')
        );
        $this->assertSame(
            ['mode' => 'text', 'value' => 'Le faucon déniché'],
            Isbn::resolveSearchQuery('Le faucon déniché')
        );
    }

    public function test_listing_upsert_request_normalizes_valid_isbn_and_rejects_invalid(): void
    {
        $request = new ListingUpsertRequest;
        $rules = ['isbn_13' => $request->rules()['isbn_13']];
        $messages = $request->messages();

        $this->assertTrue(Validator::make(['isbn_13' => '9789920265980'], $rules, $messages)->passes());
        $this->assertTrue(Validator::make(['isbn_13' => '9771234567890'], $rules, $messages)->passes());
        $this->assertTrue(Validator::make(['isbn_13' => null], $rules, $messages)->passes());

        $invalid = Validator::make(['isbn_13' => '12345'], $rules, $messages);
        $this->assertTrue($invalid->fails());
        $this->assertSame(
            'ISBN / code-barres invalide. Veuillez saisir un ISBN-10 valide ou un code EAN-13 (13 chiffres).',
            $invalid->errors()->first('isbn_13')
        );
    }
}
