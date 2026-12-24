<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class Ebook extends Model
{
    protected $fillable = [
        'slug',
        'title',
        'author',
        'description',
        'category_code',
        'language',
        'license',
        'file_path',
        'file_name',
        'file_size',
        'file_hash',
        'page_count',
        'cover_path',
        'downloads_count',
        'is_published',
        'published_at',
    ];

    protected function casts(): array
    {
        return [
            'file_size' => 'integer',
            'page_count' => 'integer',
            'downloads_count' => 'integer',
            'is_published' => 'boolean',
            'published_at' => 'datetime',
        ];
    }

    public function scopePublished(Builder $query): Builder
    {
        return $query->where('is_published', true);
    }

    public function coverUrl(): ?string
    {
        if (! $this->cover_path) {
            return null;
        }

        return rtrim((string) config('app.url'), '/').'/storage/'.ltrim($this->cover_path, '/');
    }

    public function publicUrl(): string
    {
        return rtrim((string) config('app.frontend_url'), '/').'/ebooks/'.$this->slug;
    }

    public function downloadUrl(): string
    {
        return rtrim((string) config('app.url'), '/').'/api/ebooks/'.$this->slug.'/download';
    }
}
