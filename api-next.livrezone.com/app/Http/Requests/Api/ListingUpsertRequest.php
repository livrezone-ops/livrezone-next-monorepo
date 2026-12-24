<?php

namespace App\Http\Requests\Api;

use App\Support\Isbn;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Règles communes à la création et à la mise à jour d'une annonce
 * (ex-validateListing() du ListingManagerController, partagées par
 * store() et update()).
 */
class ListingUpsertRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    protected function prepareForValidation(): void
    {
        if (! $this->has('isbn_13')) {
            return;
        }

        $raw = $this->input('isbn_13');
        if ($raw === null || trim((string) $raw) === '') {
            $this->merge(['isbn_13' => null]);

            return;
        }

        // Normalise les séparateurs (ex: 978-9920-26-598-0 -> 9789920265980)
        // et convertit un ISBN-10 valide en ISBN-13 ; sinon garde la chaîne
        // compactée pour qu'elle échoue proprement en 422 "ISBN invalide".
        $normalized = Isbn::normalizeTo13($raw, requirePrefix978Or979: false);
        $this->merge([
            'isbn_13' => $normalized ?? Isbn::compact($raw),
        ]);
    }

    public function rules(): array
    {
        return [
            'book_id' => 'nullable|integer|exists:books,id',
            'title' => 'required|string|max:255',
            'author' => 'nullable|string|max:255',
            'publisher' => 'nullable|string|max:255',
            'description' => 'nullable|string',
            'book_condition' => 'required|in:neuf,occas',
            'price' => 'required|integer|min:0',
            'discount_price' => 'nullable|integer|min:0|lt:price',
            'quantity' => 'nullable|integer|min:1',
            'category_id' => 'required|exists:categories,id',
            'parent_category_id' => 'nullable|integer|exists:categories,id',
            'level_id' => 'nullable|integer',
            'subject_id' => 'nullable|integer',
            'language_id' => 'nullable|exists:languages,id',
            'isbn_13' => ['nullable', 'string', 'regex:/^\d{13}$/'],
            'cover_image' => 'nullable|image|mimes:jpeg,png,jpg,webp|max:4096',
            'cover_source_url' => 'nullable|url',
            'remove_cover' => 'nullable|boolean',
            'gallery_images' => 'nullable|array|max:10',
            'gallery_images.*' => 'image|mimes:jpeg,png,jpg,webp|max:4096',
            'remove_image_ids' => 'nullable|array',
            'remove_image_ids.*' => 'integer',
        ];
    }

    public function messages(): array
    {
        return [
            'isbn_13.regex' => 'ISBN / code-barres invalide. Veuillez saisir un ISBN-10 valide ou un code EAN-13 (13 chiffres).',
            'gallery_images.max' => 'Vous ne pouvez pas envoyer plus de 10 images par annonce.',
            'gallery_images.*.image' => 'Chaque fichier supplémentaire doit être une image valide.',
            'gallery_images.*.mimes' => 'Formats acceptés : JPG, PNG ou WEBP.',
            'gallery_images.*.max' => 'Chaque image ne doit pas dépasser 4 Mo.',
        ];
    }
}
