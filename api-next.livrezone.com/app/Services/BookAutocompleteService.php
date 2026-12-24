<?php

namespace App\Services;

use App\Models\Book;
use App\Support\Isbn;
use Illuminate\Http\Request;
use Laravel\Scout\Builder;

class BookAutocompleteService
{
    public function __construct(
        protected ReferenceFilterService $filterService
    ) {}

    /**
     * Recherche instantanée (typeahead) de livres via Meilisearch avec vignettes.
     *
     * Exclusivement Meilisearch (règle architecture 03/09) : AUCUN fallback SQL
     * — un `LIKE '%…%'` sur 700k lignes est un scan complet de la table et
     * peut saturer MariaDB (leçon incident). Si Meilisearch est indisponible,
     * on renvoie simplement une liste vide.
     *
     * Paramètre optionnel `categories` (codes de familles/sous-catégories ou
     * IDs, CSV) : restreint les suggestions à un rayon — utilisé par la box de
     * recherche des pages /books/themes/{code}. Même résolution que GET /api/books.
     */
    public function suggest(Request $request): array
    {
        $query = trim((string) $request->get('q', ''));
        $limit = min(max(1, $request->integer('limit', 6)), 8);

        if (empty($query)) {
            return [];
        }

        try {
            $builder = $this->buildSearchQuery($query);

            $categoryIds = $this->filterService->resolveCategoryIds($request, ['categories', 'category', 'category_id', 'c']);
            if (! empty($categoryIds)) {
                $builder->whereIn('default_category_id', $categoryIds);
            }

            $books = $builder->take($limit)->get();
            $books->load(['defaultCategory.parent']);

            return $books->map(fn (Book $book) => $this->formatBook($book))->all();
        } catch (\Throwable) {
            // Meilisearch indisponible → aucune suggestion (pas de fallback SQL).
            return [];
        }
    }

    /**
     * Construit la requête Scout/Meilisearch :
     * - ISBN complet (13 chiffres, ou ISBN-10 valide converti en ISBN-13) : filtre
     *   exact `isbn_13 = ...` sans recherche floue ni tolérance aux fautes ;
     * - Préfixe ISBN-13 (`978`/`979`, 4 à 12 chiffres) ou préfixe ISBN-10 (5 à 9 chiffres,
     *   préfixé automatiquement par `978`) : recherche normalisée sur l'attribut `isbn_13`
     *   uniquement (`attributesToSearchOn`) ;
     * - Autres requêtes (titre, auteur, éditeur, y compris titres courts type "1984") :
     *   recherche plein texte standard.
     */
    private function buildSearchQuery(string $query): Builder
    {
        $resolved = Isbn::resolveSearchQuery($query);

        if ($resolved['mode'] === 'exact') {
            return Book::search('')->where('isbn_13', $resolved['value']);
        }

        if ($resolved['mode'] === 'prefix') {
            return Book::search($resolved['value'])->options(['attributesToSearchOn' => ['isbn_13']]);
        }

        return Book::search($query);
    }

    /**
     * Représentation compacte d'un livre : vignette, ISBN et chemin de
     * catégorie (parent > enfant) pour l'affichage dans le form de demande.
     */
    private function formatBook(Book $book): array
    {
        $category = $book->defaultCategory;

        return [
            'id' => $book->id,
            'title' => $book->title,
            'authors' => is_array($book->authors) ? implode(', ', $book->authors) : $book->authors,
            'isbn_13' => $book->isbn_13,
            'cover_url' => $book->cover_url,
            'cover_thumbnail_url' => $book->getCoverThumbnailUrl(160),
            'default_category_id' => $category?->id,
            'category_parent' => $category?->parent?->name_fr,
            'category_child' => $category?->name_fr,
        ];
    }
}
