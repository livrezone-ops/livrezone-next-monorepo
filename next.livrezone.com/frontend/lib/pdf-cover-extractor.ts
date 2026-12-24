// Extraction côté navigateur d'une page PDF (par défaut la page 1) en image WebP/PNG
// pour générer automatiquement la couverture des ebooks libres de droit scannés.

interface PdfViewport {
  width: number;
  height: number;
}

interface PdfPageProxy {
  getViewport(params: { scale: number }): PdfViewport;
  render(params: { canvasContext: CanvasRenderingContext2D; viewport: PdfViewport }): {
    promise: Promise<void>;
  };
}

interface PdfDocumentProxy {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageProxy>;
  destroy(): Promise<void>;
}

interface PdfJsGlobal {
  getDocument(params: { data: Uint8Array }): { promise: Promise<PdfDocumentProxy> };
}

declare global {
  interface Window {
    __livrezonePdfjs?: PdfJsGlobal;
  }
}

let loadPromise: Promise<PdfJsGlobal> | null = null;

function ensurePdfJs(): Promise<PdfJsGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Extraction disponible uniquement côté navigateur."));
  }
  if (window.__livrezonePdfjs) {
    return Promise.resolve(window.__livrezonePdfjs);
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<PdfJsGlobal>((resolve, reject) => {
    const onReady = () => {
      cleanup();
      if (window.__livrezonePdfjs) resolve(window.__livrezonePdfjs);
      else reject(new Error("Échec initialisation PDF.js"));
    };
    const onError = () => {
      cleanup();
      loadPromise = null;
      reject(new Error("Impossible de charger le moteur PDF.js"));
    };
    const cleanup = () => {
      window.removeEventListener("livrezone:pdfjs-ready", onReady);
      script.removeEventListener("error", onError);
    };

    window.addEventListener("livrezone:pdfjs-ready", onReady);
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/vendor/pdfjs/loader.mjs";
    script.addEventListener("error", onError);
    document.head.appendChild(script);
  });

  return loadPromise;
}

export async function renderPdfPageToImageBlob(
  pdfBytes: ArrayBuffer,
  pageNumber = 1,
  targetWidth = 720,
): Promise<{ blob: Blob; pageCount: number; mimeType: string }> {
  const pdfjs = await ensurePdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdfBytes) }).promise;

  try {
    const safePage = Math.min(Math.max(1, pageNumber), doc.numPages);
    const page = await doc.getPage(safePage);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, Math.max(0.8, targetWidth / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Contexte canvas indisponible.");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Conversion image échouée."));
        },
        "image/png",
        0.92,
      );
    });

    return {
      blob,
      pageCount: doc.numPages,
      mimeType: "image/png",
    };
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}
