// Rendu serveur des mockups du Studio Marketing via Chromium headless (lib/og-render.ts) + sharp.
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { loadNotoFontsCss } from "@/lib/noto-fonts";
import { fetchCoverAsDataUri } from "@/lib/og-cover";
import { renderHtmlToPNG } from "@/lib/og-render";
import {
  buildCarouselSlideHtml,
  buildCarouselSlides,
  buildSocialMockupHtml,
  CAROUSEL_MAX_BOOKS,
  MOCKUP_FORMATS,
  resolveMainLibrairieHand,
  resolveMainLibrairiePlan,
  type CarouselMockupInput,
  type SocialMockupInput,
} from "@/lib/social-mockups";

const cachedMarketingAssets = new Map<string, string>();

async function loadMarketingAssetDataUri(
  filename: string,
  mime: "image/jpeg" | "image/png",
): Promise<string> {
  const existing = cachedMarketingAssets.get(filename);
  if (existing) return existing;
  const p = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "marketing", filename);
  const b64 = (await readFile(/*turbopackIgnore: true*/ p)).toString("base64");
  const uri = `data:${mime};base64,${b64}`;
  cachedMarketingAssets.set(filename, uri);
  return uri;
}

export async function renderSocialMockupBuffer(
  input: Omit<SocialMockupInput, "fontsCss" | "showSafeGuides">,
  outputType: "png" | "jpeg" = "png",
): Promise<{ buffer: Buffer; contentType: string; width: number; height: number }> {
  const spec = MOCKUP_FORMATS[input.format] ?? MOCKUP_FORMATS.post;
  const fontsCss = await loadNotoFontsCss();

  // Embarque toutes les couvertures en data URI (zéro requête réseau dans Chromium).
  const booksWithDataUri = await Promise.all(
    input.books.slice(0, 6).map(async (b) => {
      if (!b.coverDataUri || b.coverDataUri.startsWith("data:")) return b;
      const dataUri = await fetchCoverAsDataUri(b.coverDataUri);
      return { ...b, coverDataUri: dataUri };
    }),
  );

  let backdropDataUri: string | undefined;
  let handDataUri: string | undefined;
  if (input.template === "story-realiste") {
    backdropDataUri = await loadMarketingAssetDataUri("bg-librairie-comptoir.jpg", "image/jpeg");
  } else if (input.template === "main-librairie") {
    const plan = resolveMainLibrairiePlan(input.scenePlan);
    const hand = resolveMainLibrairieHand(input.handTone);
    [backdropDataUri, handDataUri] = await Promise.all([
      loadMarketingAssetDataUri(plan.backdropFile, "image/jpeg"),
      loadMarketingAssetDataUri(hand.handFile, "image/png"),
    ]);
  }

  const html = buildSocialMockupHtml({
    ...input,
    books: booksWithDataUri,
    fontsCss,
    backdropDataUri,
    handDataUri,
    showSafeGuides: false,
  });

  // Viewport exact (1080×1920 ou 1080×1350) @2x puis resize Lanczos3 haute netteté.
  const rawPng = await renderHtmlToPNG(html, {
    width: spec.width,
    height: spec.height,
    deviceScaleFactor: 2,
  });

  const pipeline = sharp(rawPng)
    .resize(spec.width, spec.height, { kernel: "lanczos3" })
    .sharpen({ sigma: 0.6 });

  const buffer =
    outputType === "jpeg"
      ? await pipeline.jpeg({ quality: 88, chromaSubsampling: "4:4:4" }).toBuffer()
      : await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();

  return {
    buffer,
    contentType: outputType === "jpeg" ? "image/jpeg" : "image/png",
    width: spec.width,
    height: spec.height,
  };
}

// --- Archive ZIP minimale sans dépendance (méthode STORE, optimale pour des PNG déjà compressés) ---
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const checksum = crc32(entry.data);
    const size = entry.data.length;

    // Local file header (30 bytes + filename)
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // signature
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(0, 8); // compression: STORE (0)
    local.writeUInt16LE(0, 10); // mod time
    local.writeUInt16LE(0, 12); // mod date
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(size, 18); // compressed size
    local.writeUInt32LE(size, 22); // uncompressed size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra len

    localParts.push(local, nameBuf, entry.data);

    // Central directory header (46 bytes + filename)
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // signature
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    central.writeUInt16LE(0, 10); // compression: STORE (0)
    central.writeUInt16LE(0, 12); // mod time
    central.writeUInt16LE(0, 14); // mod date
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(size, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk start
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + entry.data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localParts, centralDir, eocd]);
}

/**
 * Rend toutes les slides d'un carrousel en PNG HD (sérialisées via le singleton Chromium)
 * et retourne une archive ZIP prête à publier sur Facebook / Instagram / LinkedIn.
 */
export async function renderCarouselZipBuffer(
  input: Omit<CarouselMockupInput, "fontsCss" | "showSafeGuides" | "slideIndex">,
): Promise<{ buffer: Buffer; slideCount: number; width: number; height: number }> {
  const spec = MOCKUP_FORMATS[input.format] ?? MOCKUP_FORMATS.post;
  const fontsCss = await loadNotoFontsCss();

  // Précharge toutes les couvertures en data URI une seule fois (zéro requête réseau dans Chromium).
  const booksWithDataUri = await Promise.all(
    input.books.slice(0, CAROUSEL_MAX_BOOKS).map(async (b) => {
      if (!b.coverDataUri || b.coverDataUri.startsWith("data:")) return b;
      const dataUri = await fetchCoverAsDataUri(b.coverDataUri);
      return { ...b, coverDataUri: dataUri };
    }),
  );

  const slides = buildCarouselSlides(booksWithDataUri);
  const zipEntries: Array<{ name: string; data: Buffer }> = [];

  for (let i = 0; i < slides.length; i++) {
    const { html, slide } = buildCarouselSlideHtml({
      ...input,
      books: booksWithDataUri,
      slideIndex: i,
      fontsCss,
      showSafeGuides: false,
    });

    const rawPng = await renderHtmlToPNG(html, {
      width: spec.width,
      height: spec.height,
      deviceScaleFactor: 2,
    });

    const pngBuffer = await sharp(rawPng)
      .resize(spec.width, spec.height, { kernel: "lanczos3" })
      .sharpen({ sigma: 0.6 })
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer();

    zipEntries.push({ name: slide.filename, data: pngBuffer });
  }

  return {
    buffer: buildZipBuffer(zipEntries),
    slideCount: zipEntries.length,
    width: spec.width,
    height: spec.height,
  };
}
