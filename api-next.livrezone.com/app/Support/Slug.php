<?php

namespace App\Support;

use Normalizer;

/**
 * Slugs canoniques alignés sur le frontend (lib/book-slug.ts) :
 * conserve les lettres Unicode (latin + arabe) et chiffres, supprime les
 * diacritiques combinants (accents, tashkeel) et tout tiret final.
 */
class Slug
{
    public static function title(?string $title, int $slice = 60): string
    {
        $value = mb_strtolower((string) $title, 'UTF-8');

        if (class_exists(Normalizer::class)) {
            $normalized = Normalizer::normalize($value, Normalizer::FORM_D);
            if (is_string($normalized)) {
                $value = $normalized;
            }
        }

        $value = preg_replace('/\p{M}+/u', '', $value) ?? $value;
        $value = preg_replace('/[^\p{L}\p{N}]+/u', '-', $value) ?? $value;
        $value = trim($value, '-');

        if ($slice > 0) {
            $value = rtrim(mb_substr($value, 0, $slice, 'UTF-8'), '-');
        }

        return $value;
    }

    public static function listing(int $id, ?string $isbn13, ?string $title, bool $encode = false): string
    {
        $isbn = trim((string) $isbn13);
        $isbnPart = $isbn !== '' ? $isbn : 'livre';
        $titleSlug = self::title($title);
        $slug = "{$id}-{$isbnPart}".($titleSlug !== '' ? "-{$titleSlug}" : '');

        return $encode ? rawurlencode($slug) : $slug;
    }
}
