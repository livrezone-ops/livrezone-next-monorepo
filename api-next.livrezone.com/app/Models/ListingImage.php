<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class ListingImage extends Model
{
    protected $fillable = [
        'listing_id',
        'path',
        'sort_order',
    ];

    protected $appends = [
        'url',
    ];

    protected $casts = [
        'listing_id' => 'integer',
        'sort_order' => 'integer',
    ];

    protected static function boot(): void
    {
        parent::boot();

        // Supprime le fichier physique uniquement s'il appartient aux uploads utilisateurs.
        static::deleting(function (ListingImage $image) {
            if (Listing::isUserUploadedCover($image->path)) {
                Storage::disk('public')->delete($image->path);
            }
        });
    }

    public function listing(): BelongsTo
    {
        return $this->belongsTo(Listing::class);
    }

    public function getUrlAttribute(): string
    {
        return asset('storage/'.$this->path);
    }
}
