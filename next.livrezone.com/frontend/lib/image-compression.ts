/**
 * Compression et redimensionnement côté client avant upload (WebP, repli JPEG).
 * Réduit une photo téléphone (3–4 Mo) à ~150–250 Ko pour éviter les erreurs
 * HTTP 413 et accélérer l'envoi mobile (notamment pour 5 à 10 photos).
 */

export interface CompressImageOptions {
  /** Dimension maximale (largeur ou hauteur) en pixels. Défaut : 1200. */
  maxDimension?: number;
  /** Qualité d'encodage entre 0 et 1. Défaut : 0.82. */
  quality?: number;
}

const DEFAULT_MAX_DIMENSION = 1200;
const DEFAULT_QUALITY = 0.82;
const SKIP_IF_SMALLER_BYTES = 350 * 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

function replaceExtension(filename: string, newExt: string): string {
  const base = filename.replace(/\.[^/.]+$/, "") || "photo";
  return `${base}.${newExt}`;
}

function loadImageElement(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Impossible de lire l'image."));
    };
    img.src = objectUrl;
  });
}

async function decodeImageSource(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback <img> pour les navigateurs ou formats non pris en charge par createImageBitmap
    }
  }
  return loadImageElement(file);
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {},
): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options.quality ?? DEFAULT_QUALITY;

  let source: Awaited<ReturnType<typeof decodeImageSource>> | null = null;
  try {
    source = await decodeImageSource(file);
    if (!source.width || !source.height) {
      return file;
    }

    const largestSide = Math.max(source.width, source.height);
    const scale = largestSide > maxDimension ? maxDimension / largestSide : 1;
    const targetWidth = Math.max(1, Math.round(source.width * scale));
    const targetHeight = Math.max(1, Math.round(source.height * scale));

    // Image déjà légère et dans les dimensions cibles : inutile de la ré-encoder.
    if (
      scale === 1 &&
      file.size <= SKIP_IF_SMALLER_BYTES &&
      ACCEPTED_TYPES.has(file.type.toLowerCase())
    ) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    source.draw(ctx, targetWidth, targetHeight);

    let blob = await canvasToBlob(canvas, "image/webp", quality);
    let ext = "webp";
    let mime = "image/webp";

    // Certains navigateurs retournent image/png ou null pour image/webp.
    if (!blob || blob.type !== "image/webp") {
      const jpegBlob = await canvasToBlob(canvas, "image/jpeg", quality);
      if (jpegBlob && jpegBlob.type === "image/jpeg") {
        blob = jpegBlob;
        ext = "jpg";
        mime = "image/jpeg";
      }
    }

    if (!blob) {
      return file;
    }

    // Si la compression n'a rien gagné sur un format déjà accepté, garder l'original.
    if (blob.size >= file.size && ACCEPTED_TYPES.has(file.type.toLowerCase())) {
      return file;
    }

    return new File([blob], replaceExtension(file.name, ext), {
      type: mime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    source?.cleanup();
  }
}

export function isAcceptedImageFile(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  if (type.startsWith("image/")) {
    return true;
  }
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || "");
}
