<?php

namespace App\Models;

use App\Traits\HasCoverUrls;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;
use Laravel\Scout\Searchable;

class Book extends Model
{
    use HasCoverUrls, HasFactory, Searchable;

    /**
     * Get the indexable data array for the model.
     *
     * @return array
     */
    public function toSearchableArray()
    {
        return [
            'id' => (int) $this->id,
            'title' => $this->title,
            'authors' => is_array($this->authors) ? implode(', ', $this->authors) : $this->authors,
            // Filtre exact par auteur (04/09) : tableau d'auteurs déclarés filterable.
            // Un filtre Meilisearch `authors_list = "Nom Prenom"` matche l'élément exact
            // (insensible à la casse), sans fuzzy ni fallback approximatif.
            'authors_list' => array_values(array_filter((array) ($this->authors ?? []), fn ($a) => trim((string) $a) !== '')),
            'isbn_13' => $this->isbn_13,
            'publisher' => $this->publisher,
            'cover_url' => $this->cover_url, // Inclus pour affichage direct depuis Meilisearch
            // Champs de filtre (doivent être déclarés filterable côté Meilisearch)
            'default_category_id' => $this->default_category_id,
            'language_id' => $this->language_id,
            'default_level_id' => $this->default_level_id,
            // Filtre matière (demande 23/08, débloqué 06/09 avec le réimport complet
            // de l'index — 697 165/697 172 livres renseignés)
            'default_subject_id' => $this->default_subject_id,
            'created_at' => $this->created_at?->timestamp,
        ];
    }

    protected $appends = [
        'cover_url',
        'cover_thumbnail_url',
    ];

    protected $fillable = [
        'isbn_13',
        'title',
        'normalized_title',
        'authors',
        'publisher',
        'description',
        'publication_date',
        'language_id',
        'page_count',
        'indicative_price',
        'indicative_price_currency',
        'cover_path',
        'cover_source_url',
        'metadata_source',
        'metadata_sources',
        'default_category_id',
        'default_level_id',
        'default_subject_id',
        'breadcrumb',
        'last_verified_at',
    ];

    protected $casts = [
        'authors' => 'array',
        'metadata_sources' => 'array',
        'publication_date' => 'date',
        'last_verified_at' => 'datetime',
        'indicative_price' => 'decimal:2',
    ];

    public function language()
    {
        return $this->belongsTo(Language::class);
    }

    public function defaultCategory()
    {
        return $this->belongsTo(Category::class, 'default_category_id');
    }

    public function defaultLevel()
    {
        return $this->belongsTo(Level::class, 'default_level_id');
    }

    public function defaultSubject()
    {
        return $this->belongsTo(Subject::class, 'default_subject_id');
    }

    public function listings()
    {
        return $this->hasMany(Listing::class);
    }

    /**
     * Invalide aussi les caches Edge / Next.js / navigateur (30 j) quand la
     * couverture catalogue est remplacée (BookCoverService met à jour last_verified_at).
     */
    protected function coverCacheVersion(): ?string
    {
        return $this->last_verified_at ? (string) $this->last_verified_at->timestamp : null;
    }

    /**
     * Modération des couvertures : masque les ISBN de la liste
     * config('livrezone.blocked_cover_isbns') (cf. HasCoverUrls).
     */
    protected function coverModerationBlocked(): bool
    {
        $isbn = (string) $this->isbn_13;

        return $isbn !== ''
            && in_array($isbn, (array) config('livrezone.blocked_cover_isbns', []), true);
    }

    /**
     * Synchronise immédiatement ce livre dans Meilisearch (sans attendre la queue),
     * avec repli vers la file d'attente si Meilisearch est momentanément indisponible.
     */
    public function syncSearchNow(): void
    {
        try {
            $this->searchableSync();
        } catch (\Throwable $e) {
            Log::warning('Book::syncSearchNow fallback queue: '.$e->getMessage(), ['book_id' => $this->id]);
            $this->searchable();
        }
    }
}
