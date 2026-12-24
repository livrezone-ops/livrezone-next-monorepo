// Rendu de l'image OG des fiches annonce avec cache 3 niveaux.
// Contexte (retour utilisateur 19/09) : rendre à chaque partage coûte trop de
// CPU (satori + conversion sharp des couvertures webp). Le rendu n'arrive donc
// qu'une fois par VERSION d'annonce : clé disque dérivée de updated_at + prix +
// couverture + TEMPLATE_VERSION. L'URL publique /api/og/listing/<id> est
// versionnée par ETag et servie avec Cache-Control long (CF/navigateurs/FB).
//
// Niveaux : mémoire LRU (50) → disque OG_CACHE_DIR → rendu satori unique.
// Cas dégradés :
// - couverture momentanément indisponible → rendu SANS couverture, mémoire
//   10 min seulement (pas d'écriture disque) : on réessaie la couverture à la
//   prochaine demande au lieu de graver un placeholder pour la vie du fichier.
// - échec satori → servie la dernière image disque de cette annonce (stale),
//   à défaut le PNG de marque statique /og-image.png (route).
// - API indisponible / annonce introuvable → null → la route sert /og-image.png.
// NB : pas de purge automatique disque — ~100 Ko par annonce partagée, monté
// sur volume persistant ; à surveiller avant tout partage massif.
import { createHash } from "node:crypto";
import sharp from "sharp";
import { readFile, readdir, rename, writeFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { getPublicListing, resolveListingCover, type ListingDetail } from "./listings-api";
import { fetchCoverAsDataUri, fetchCoverBuffer } from "./og-cover";
import { renderCardPNG } from "./og-render";
import { buildCardHtml } from "./og-html";

// v4 (19/09) : carte « visuel-first » — plus aucun texte rasterisé fin
// (titre/ISBN/état passés en og:title/og:description natifs), rendu 2×
// 2400×1260, sortie JPEG.
// v5 (19/09) : retrait des boxShadow — le flou gaussien est rasterisé par
// resvg.wasm et coûtait ~4 s par ombre à 2400×1260 (rendu entier > 10 s).
// v6 (19/09) : moteur de rendu Chromium (Puppeteer) — qualité « outil pro »
// (antialiasing navigateur, vraies ombres) à la place de satori/resvg.
// v7 (19/09) : design « mockup Canva » choisi par le propriétaire — fond
// sombre + glow bleu/violet, titre géant blanc, couverture en perspective 3D.
// v8 (19/09) : refonte netteté Facebook & fidélité maquette — fond clair pastel,
// logo officiel exact, titre géant violet du site, prix très grand (#F97316),
// badges état BookCard (Neuf/Occasion), suppression ISBN, couverture 3D sans mobile.
// v9 (19/09) : sortie pré-réduite 1200×630 (Lanczos3 + sharpen) — Facebook
// affiche la carte à ~500 px ; partis de 2400 px, son scaler réduisait d'un
// facteur 4,8× et détruisait le texte. En livrant 1200 px, la réduction côté
// Facebook tombe à 2,4× et le sharpen pré-compense sa recompression JPEG.
// v10 (19/09 soir) : badge NEUF/OCCASION déplacé de la colonne texte vers un
// ruban incliné 45° posé sur le coin supérieur gauche de la couverture
// (demande propriétaire) — frère de .mockup-card, hors perspective 3D.
// v11 (10/12) : design sombre contrasté (#1a0a40 -> #2e1065), couverture
// complète non coupée (inclinaison <= 4 deg), pilule d'état 2D (NEUF/OCCASION),
// auteur + ville sous le titre, CTA orange "Voir sur LivreZone.com", et sortie
// PNG optimisé 1200×630 pour éviter la double compression JPEG côté Facebook/WhatsApp.
// v12 (10/12) : devise "Dh" et prix d'origine barré agrandi pour une meilleure
// lisibilité sur mobile/Facebook.
// v13 (18/12) : invalidation cache OG après ajout des polices locales NotoSansArabic.
export const TEMPLATE_VERSION = "v13";

export const OG_CACHE_DIR =
  process.env.OG_CACHE_DIR || path.join("/tmp", "og-cache");

const MEMORY_MAX = 50;
const TRANSIENT_MEMORY_TTL_MS = 10 * 60 * 1000;

export interface OgRenderResult {
  buffer: Buffer;
  contentType: "image/png" | "image/jpeg";
  version: string;
  /** true = rendue sans couverture (indisponible), à ne pas graver disque. */
  transient: boolean;
  cache: "memory" | "disk" | "render";
}

export type OgRenderMode = "mockup" | "cover";

interface MemoryEntry {
  buffer: Buffer;
  contentType: "image/png" | "image/jpeg";
  version: string;
  transient: boolean;
  expiresAt: number; // 0 = jamais
}

const memory = new Map<string, MemoryEntry>();
let diskDisabled = false;

function remember(
  key: string,
  buffer: Buffer,
  contentType: "image/png" | "image/jpeg",
  version: string,
  transient: boolean,
): void {
  if (memory.size >= MEMORY_MAX) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  memory.set(key, {
    buffer,
    contentType,
    version,
    transient,
    expiresAt: transient ? Date.now() + TRANSIENT_MEMORY_TTL_MS : 0,
  });
}

function rememberFresh(key: string, entry: MemoryEntry): void {
  memory.delete(key);
  memory.set(key, entry);
}

/** Version = empreinte de tout ce qui influence le visuel de la carte. */
function versionOf(listing: ListingDetail): string {
  const cover = resolveListingCover(listing) ?? "";
  const authors = Array.isArray(listing.book?.authors)
    ? listing.book.authors.join(", ")
    : "";
  const city = listing.user?.profile?.city?.name ?? "";
  return createHash("sha256")
    .update(
      [
        TEMPLATE_VERSION,
        listing.updated_at ?? "",
        listing.title,
        listing.book_condition,
        String(listing.price),
        listing.discount_price ?? "",
        authors,
        city,
        cover,
        listing.book?.updated_at ?? "",
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 12);
}

function diskPath(key: string, ext: string): string {
  // turbopackIgnore ci-dessous : OG_CACHE_DIR vient de l'env (volume docker),
  // l'analyseur de build ne doit pas tracer tout le projet pour autant.
  return path.join(/*turbopackIgnore: true*/ OG_CACHE_DIR, `${key}.${ext}`);
}

async function writeDisk(key: string, ext: "png" | "jpg", buffer: Buffer): Promise<boolean> {
  if (diskDisabled) return false;
  try {
    await mkdir(/*turbopackIgnore: true*/ OG_CACHE_DIR, { recursive: true });
    const tmp = diskPath(key, `tmp-${process.pid}-${Date.now()}`);
    await writeFile(/*turbopackIgnore: true*/ tmp, buffer);
    await rename(/*turbopackIgnore: true*/ tmp, /*turbopackIgnore: true*/ diskPath(key, ext));
    return true;
  } catch {
    // FS non monté/lecture seule : on continue en mémoire, pas d'erreur fatale.
    diskDisabled = true;
    return false;
  }
}

async function lastStalePng(listingId: number): Promise<Buffer | null> {
  try {
    const prefix = `og-listing-${listingId}-`;
    const candidates = (await readdir(/*turbopackIgnore: true*/ OG_CACHE_DIR))
      .filter((f) => f.startsWith(prefix) && f.endsWith(".png"));
    // La plus récemment modifiée, pas la première du tri lexicographique
    // (les hash de version ne se classent pas chronologiquement).
    let newest: { name: string; mtime: number } | null = null;
    for (const f of candidates) {
      const p = path.join(/*turbopackIgnore: true*/ OG_CACHE_DIR, f);
      try {
        const st = await stat(/*turbopackIgnore: true*/ p);
        if (!newest || st.mtimeMs > newest.mtime) newest = { name: f, mtime: st.mtimeMs };
      } catch {
        continue;
      }
    }
    if (newest) {
      const stalePath = path.join(/*turbopackIgnore: true*/ OG_CACHE_DIR, newest.name);
      return await readFile(/*turbopackIgnore: true*/ stalePath);
    }
  } catch {
    // pas de cache disque accessible
  }
  return null;
}

function buildTemplateData(listing: ListingDetail, coverDataUri: string | null) {
  const original = Number(listing.price);
  const discounted = Number(listing.discount_price);
  const hasDiscount =
    listing.discount_price != null &&
    Number.isFinite(discounted) &&
    discounted < original;
  const rawAuthors = listing.book?.authors;
  const author = Array.isArray(rawAuthors)
    ? rawAuthors.filter(Boolean).join(", ")
    : typeof rawAuthors === "string"
      ? rawAuthors
      : null;
  return {
    title: listing.title,
    price: hasDiscount ? discounted : original,
    originalPrice: hasDiscount ? original : null,
    condition: listing.book_condition,
    isbn: listing.book?.isbn_13 || listing.isbn_13 || null,
    author,
    city: listing.user?.profile?.city?.name ?? null,
    coverDataUri,
  };
}

async function renderCoverOnlyJpeg(
  listing: ListingDetail,
  version: string,
): Promise<OgRenderResult | null> {
  const coverUrl = resolveListingCover(listing);
  if (!coverUrl) return null;

  const key = `og-cover-${listing.id}-${version}`;
  const mem = memory.get(key);
  if (mem && (mem.expiresAt === 0 || mem.expiresAt > Date.now())) {
    rememberFresh(key, mem);
    return {
      buffer: mem.buffer,
      contentType: mem.contentType,
      version: mem.version,
      transient: mem.transient,
      cache: "memory",
    };
  }

  try {
    const cachedJpg = await readFile(diskPath(key, "jpg"));
    remember(key, cachedJpg, "image/jpeg", version, false);
    return {
      buffer: cachedJpg,
      contentType: "image/jpeg",
      version,
      transient: false,
      cache: "disk",
    };
  } catch {
    // miss disque
  }

  const raw = await fetchCoverBuffer(coverUrl);
  if (!raw) return null;

  // WhatsApp gère parfois mal le WebP ou les fichiers >300 Ko : conversion en
  // JPEG universel (max 800 px, fond blanc si PNG transparent) sans recadrage.
  const buffer = await sharp(raw.buffer)
    .rotate()
    .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 88, chromaSubsampling: "4:4:4" })
    .toBuffer();

  await writeDisk(key, "jpg", buffer);
  remember(key, buffer, "image/jpeg", version, false);
  return {
    buffer,
    contentType: "image/jpeg",
    version,
    transient: false,
    cache: "render",
  };
}

export async function renderListingOG(
  id: string,
  mode: OgRenderMode = "mockup",
): Promise<OgRenderResult | null> {
  const listing = await getPublicListing(id);
  if (!listing) {
    console.error("[og] getPublicListing null pour", id);
    return null;
  }

  const version = versionOf(listing);

  if (mode === "cover") {
    const coverResult = await renderCoverOnlyJpeg(listing, version);
    if (coverResult) return coverResult;
    // Si aucune couverture disponible, bascule sur la carte mockup par défaut.
  }

  const key = `og-listing-${listing.id}-${version}`;

  // 1. Mémoire (les entrées transientes expirées sont ignorées).
  const mem = memory.get(key);
  if (mem && (mem.expiresAt === 0 || mem.expiresAt > Date.now())) {
    rememberFresh(key, mem);
    return {
      buffer: mem.buffer,
      contentType: mem.contentType,
      version: mem.version,
      transient: mem.transient,
      cache: "memory",
    };
  }

  // 2. Disque (seules les rendues avec couverture / sans couverture du tout
  // sont gravées — jamais les transientes).
  try {
    const cachedPng = await readFile(diskPath(key, "png"));
    remember(key, cachedPng, "image/png", version, false);
    return { buffer: cachedPng, contentType: "image/png", version, transient: false, cache: "disk" };
  } catch {
    // miss disque
  }

  // 3. Rendu unique via Chromium (lib/og-render.ts) — HTML embarquant tout
  // en data URI, screenshot 1200×630 @2× → PNG optimisé 1200×630.
  const coverUrl = resolveListingCover(listing);
  const coverDataUri = coverUrl ? await fetchCoverAsDataUri(coverUrl) : null;
  const transient = Boolean(coverUrl) && !coverDataUri;

  try {
    const started = Date.now();
    const png = await renderCardPNG(await buildCardHtml(buildTemplateData(listing, coverDataUri)));
    // Sortie PNG optimisé 1200×630 (Lanczos3 + léger sharpen + palette PNG)
    // pour éviter la double compression JPEG côté Facebook/WhatsApp tout en
    // restant sous ~200 Ko (seuil fiable des crawlers WhatsApp).
    const buffer = await sharp(png)
      .resize(1200, 630, { kernel: "lanczos3" })
      .sharpen({ sigma: 0.6 })
      .png({ compressionLevel: 9, palette: true, quality: 92, effort: 8 })
      .toBuffer();
    console.error(`[og] rendu ${id} en ${Date.now() - started}ms`);
    if (transient) {
      remember(key, buffer, "image/png", version, true);
    } else {
      await writeDisk(key, "png", buffer);
      remember(key, buffer, "image/png", version, false);
    }
    return { buffer, contentType: "image/png", version, transient, cache: "render" };
  } catch (err) {
    // Rendu impossible : dernière PNG connue de cette annonce, sinon echec.
    console.error(
      "[og] échec rendu satori pour",
      id,
      err,
      "| coverDataUri:",
      coverDataUri ? `${coverDataUri.slice(0, 30)}… (${coverDataUri.length} chars)` : "null",
    );
    const stale = await lastStalePng(listing.id);
    if (stale) {
      return { buffer: stale, contentType: "image/png", version, transient: false, cache: "disk" };
    }
    throw err;
  }
}
