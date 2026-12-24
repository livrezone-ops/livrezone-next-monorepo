<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ebook;
use App\Services\EbookService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminEbookController extends Controller
{
    public function index(Request $request, EbookService $ebookService): JsonResponse
    {
        return response()->json($ebookService->listAdmin($request->all()));
    }

    public function scan(EbookService $ebookService): JsonResponse
    {
        return response()->json($ebookService->scanDirectory());
    }

    public function upload(Request $request, EbookService $ebookService): JsonResponse
    {
        $validated = $request->validate([
            'pdf' => ['required', 'file', 'mimes:pdf', 'max:102400'],
            'cover' => ['nullable', 'image', 'max:8192'],
            'title' => ['nullable', 'string', 'max:200'],
            'author' => ['nullable', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:3000'],
            'category_code' => ['nullable', 'string', 'max:50'],
            'language' => ['nullable', 'string', 'max:20'],
            'license' => ['nullable', 'string', 'max:120'],
            'is_published' => ['nullable', 'boolean'],
        ]);

        $ebook = $ebookService->storeUploadedPdf(
            $request->file('pdf'),
            $request->file('cover'),
            $validated,
        );

        return response()->json([
            'message' => 'Ebook PDF importé avec succès.',
            'data' => $ebookService->serialize($ebook, true),
        ], 201);
    }

    public function update(Request $request, Ebook $ebook, EbookService $ebookService): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:200'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:200'],
            'author' => ['sometimes', 'nullable', 'string', 'max:150'],
            'description' => ['sometimes', 'nullable', 'string', 'max:3000'],
            'category_code' => ['sometimes', 'nullable', 'string', 'max:50'],
            'language' => ['sometimes', 'nullable', 'string', 'max:20'],
            'license' => ['sometimes', 'nullable', 'string', 'max:120'],
            'page_count' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50000'],
            'is_published' => ['sometimes', 'boolean'],
        ]);

        $updated = $ebookService->updateEbook($ebook, $validated);

        return response()->json([
            'message' => 'Ebook mis à jour.',
            'data' => $ebookService->serialize($updated, true),
        ]);
    }

    public function uploadCover(Request $request, Ebook $ebook, EbookService $ebookService): JsonResponse
    {
        $request->validate([
            'cover' => ['required', 'image', 'max:8192'],
        ]);

        $updated = $ebookService->updateCoverFromUpload($ebook, $request->file('cover'));

        return response()->json([
            'message' => 'Couverture enregistrée.',
            'data' => $ebookService->serialize($updated, true),
        ]);
    }

    public function streamPdf(Ebook $ebook, EbookService $ebookService)
    {
        $fullPath = $ebookService->resolvePdfPath($ebook->file_path);
        if (! $fullPath) {
            abort(404, 'Fichier PDF introuvable.');
        }

        return response()->file($fullPath, [
            'Content-Type' => 'application/pdf',
            'Cache-Control' => 'private, max-age=300',
        ]);
    }

    public function destroy(Request $request, Ebook $ebook, EbookService $ebookService): JsonResponse
    {
        $deletePdf = (bool) $request->boolean('delete_file', false);
        $ebookService->deleteEbook($ebook, $deletePdf);

        return response()->json(['message' => 'Ebook supprimé.']);
    }
}
