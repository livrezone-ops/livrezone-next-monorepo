<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ebook;
use App\Services\EbookService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class EbookController extends Controller
{
    public function index(Request $request, EbookService $ebookService): JsonResponse
    {
        return response()->json($ebookService->listPublic($request->all()));
    }

    public function show(string $slug, EbookService $ebookService): JsonResponse
    {
        $ebook = Ebook::published()->where('slug', $slug)->first();
        if (! $ebook) {
            return response()->json(['message' => 'Ebook introuvable.'], 404);
        }

        return response()->json([
            'data' => $ebookService->serialize($ebook, false),
        ]);
    }

    public function download(string $slug, EbookService $ebookService)
    {
        $ebook = Ebook::published()->where('slug', $slug)->first();
        if (! $ebook) {
            abort(404, 'Ebook introuvable.');
        }

        $fullPath = $ebookService->resolvePdfPath($ebook->file_path);
        if (! $fullPath) {
            abort(404, 'Fichier PDF indisponible.');
        }

        $ebook->increment('downloads_count');

        $downloadName = $ebook->slug.'.pdf';

        return response()->download($fullPath, $downloadName, [
            'Content-Type' => 'application/pdf',
            'Cache-Control' => 'public, max-age=3600',
        ]);
    }
}
