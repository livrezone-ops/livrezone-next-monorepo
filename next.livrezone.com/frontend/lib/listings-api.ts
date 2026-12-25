// Récupération publique des annonces pour le SSR (SEO).
// Même convention d'URL que la page d'accueil (INTERNAL_API_URL puis NEXT_PUBLIC_API_URL).
import { cache } from "react";
import { SITE_URL } from "@/lib/site-url";
import { listingSlug, slugifyTitle } from "@/lib/book-slug";

export interface ListingImage {
  id: number;
  listing_id?: number;
  path: string;
  sort_order: number;
  url: string;
}

export interface ListingSummary {
  id: number;
  user_id: number;
  title: string;
  price: number;
  discount_price?: number | null;
  book_condition: string;
  isbn_13?: string | null;
  cover_path?: string | null;
  cover_url?: string | null;
  cover_source_url?: string | null;
  cover_thumbnail_url?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  book?: {
    isbn_13?: string | null;
    authors?: string[] | string | null;
    cover_path?: string | null;
    cover_url?: string | null;
    cover_thumbnail_url?: string | null;
  } | null;
  user?: {
    id: number;
    profile?: {
      nickname?: string | null;
      city?: {
        name?: string | null;
      } | null;
    } | null;
  } | null;
}

export interface PublicListingsResult {
  ok: boolean;
  data: ListingSummary[];
  total: number;
  lastPage: number;
  currentPage: number;
  priceMin?: number;
  priceMax?: number;
  facets?: {
    categories?: Record<string, number>;
  };
}

export interface ListingsQuery {
  search?: string;
  isbn?: string;
  category?: string;
  level?: string;
  subject?: string;
  language?: string;
  condition?: string;
  cities?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: string;
  page?: number;
  limit?: number;
  userId?: number;
}

export interface CityRef {
  id: number;
  name: string;
}

export interface PublicProfile {
  user_id: number;
  nickname: string;
  profile_type?: string | null;
  logo?: string | null;
  adresse?: string | null;
  phone?: string | null;
  has_whatsapp?: boolean | null;
  delivery_option?: string | null;
  rating_average: number;
  rating_count: number;
  listing_count: number;
  city?: CityRef | null;
}

export function slugify(text: string): string {
  return slugifyTitle(text);
}

export function buildListingPath(listing: ListingSummary): string {
  const nickname =
    listing.user?.profile?.nickname || `utilisateur-${listing.user_id}`;
  const isbn = listing.isbn_13 || listing.book?.isbn_13 || null;
  return `/${nickname}/${listingSlug({ id: listing.id, isbn_13: isbn, title: listing.title })}`;
}

/**
 * Chaîne unique de résolution de couverture pour toutes les cartes d'annonces :
 * 1. Couverture du livre catalogue (proxy ISBN, via book.cover_url)
 * 2. Couverture uploadée par l'utilisateur — URL prête à l'emploi (cover_url)
 * 3. Couverture uploadée via chemin relatif (cover_path → /storage/…)
 * 4. URL source externe (imports) — sinon null (placeholder côté carte)
 */
export function resolveListingCover(
  listing: Pick<
    ListingSummary,
    "cover_url" | "cover_path" | "cover_source_url" | "book"
  >,
): string | null {
  // La couverture catalogue n'est fiable que si le livre possède un
  // cover_path (proxy / storage). Sans cover_path, book.cover_url n'est
  // qu'un fallback externe (source d'import, parfois un placeholder du
  // type woocommerce-placeholder) qui ne doit pas masquer la photo réelle
  // uploadée par le vendeur.
  const bookCover = listing.book?.cover_url;
  if (bookCover && listing.book?.cover_path) return bookCover;
  if (listing.cover_url) return listing.cover_url;
  if (listing.cover_path) return `${API_BASE}/storage/${listing.cover_path}`;
  return bookCover || listing.cover_source_url || null;
}

function isPlaceholderCoverUrl(url?: string | null): boolean {
  return !url || url.includes("no-cover.svg");
}

function isUserUploadPath(path?: string | null): boolean {
  if (!path) return false;
  return path.startsWith("covers/users/") || path.startsWith("book-covers/user-uploads/");
}

/**
 * Liste ordonnée et dédupliquée de toutes les images d'une annonce :
 * 1. Couverture principale (catalogue `books` prioritaire via resolveListingCover)
 * 2. Ancienne photo vendeur dans `listing.cover_path` si distincte de la couverture catalogue
 * 3. Photos supplémentaires de la galerie `listing.images`
 */
export function resolveListingGallery(
  listing: Pick<
    ListingDetail,
    "cover_url" | "cover_path" | "cover_source_url" | "book" | "images"
  >,
): string[] {
  const urls: string[] = [];
  const pushUnique = (candidate?: string | null) => {
    const clean = candidate?.trim();
    if (!clean || isPlaceholderCoverUrl(clean) || urls.includes(clean)) {
      return;
    }
    urls.push(clean);
  };

  pushUnique(resolveListingCover(listing));

  if (isUserUploadPath(listing.cover_path)) {
    pushUnique(listing.cover_url || `${API_BASE}/storage/${listing.cover_path}`);
  }

  if (Array.isArray(listing.images) && listing.images.length > 0) {
    const sorted = [...listing.images].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id,
    );
    for (const img of sorted) {
      pushUnique(img.url || (img.path ? `${API_BASE}/storage/${img.path}` : null));
    }
  }

  return urls;
}

const API_BASE = (process.env.INTERNAL_API_URL
  || process.env.NEXT_PUBLIC_API_URL
  || "https://api-next.livrezone.com").replace(/\/api\/?$/, "");

export async function getPublicListings(query: ListingsQuery): Promise<PublicListingsResult> {
  const params = new URLSearchParams();

  if (query.search) params.set("search", query.search);
  if (query.category) params.set("category", query.category);
  if (query.level) params.set("level", query.level);
  if (query.subject) params.set("subject", query.subject);
  if (query.language) params.set("language", query.language);
  if (query.condition) params.set("condition", query.condition);
  if (query.cities) params.set("city", query.cities);
  if (query.isbn) params.set("isbn", query.isbn);
  if (query.minPrice !== undefined && query.minPrice !== null) params.set("min_price", String(query.minPrice));
  if (query.maxPrice !== undefined && query.maxPrice !== null) params.set("max_price", String(query.maxPrice));
  if (query.userId) params.set("user_id", String(query.userId));
  params.set("sort", query.sort || "latest");
  params.set("page", String(query.page || 1));
  params.set("limit", String(query.limit || 12));

  const empty: PublicListingsResult = {
    ok: false,
    data: [],
    total: 0,
    lastPage: 1,
    currentPage: query.page || 1,
  };

  try {
    const res = await fetch(`${API_BASE}/api/listings?${params.toString()}`, {
      next: { revalidate: 60 },
      headers: { Accept: "application/json", Host: "api-next.livrezone.com" },
    });

    if (!res.ok) return empty;

    const json = await res.json();
    return {
      ok: true,
      data: Array.isArray(json.data) ? json.data : [],
      total: typeof json.total === "number" ? json.total : 0,
      lastPage: typeof json.last_page === "number" ? json.last_page : 1,
      currentPage: typeof json.current_page === "number" ? json.current_page : 1,
      priceMin: typeof json.price_min === "number" ? json.price_min : undefined,
      priceMax: typeof json.price_max === "number" ? json.price_max : undefined,
      facets: json.facets,
    };
  } catch {
    return empty;
  }
}

export interface ListingDetail {
  id: number;
  user_id: number;
  title: string;
  author?: string | null;
  publisher?: string | null;
  description: string;
  book_condition: string;
  price: number;
  discount_price?: number | null;
  cover_path?: string | null;
  cover_url?: string | null;
  cover_source_url?: string | null;
  cover_thumbnail_url?: string | null;
  images?: ListingImage[];
  isbn_13?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  user: {
    id: number;
    name: string;
    profile?: {
      nickname: string;
      phone?: string | null;
      has_whatsapp?: boolean | null;
      delivery_option?: string | null;
      rating_average?: number;
      rating_count?: number;
      city?: { name: string } | null;
    } | null;
  };
  book?: {
    isbn_13: string;
    publisher?: string | null;
    publication_date?: string | null;
    authors?: string[] | null;
    page_count?: number | null;
    cover_path?: string | null;
    cover_url?: string | null;
    cover_thumbnail_url?: string | null;
    /** MAJ du livre catalogue — fait aussi bouger la version de l'image OG. */
    updated_at?: string | null;
  } | null;
  category?: { name_fr: string; parent?: { name_fr: string } | null } | null;
  level?: { name_fr: string; code?: string } | null;
  subject?: { name_fr: string; code?: string } | null;
  /** Horodatage de dernière modification — clé de version de l'image OG. */
  updated_at?: string | null;
}

// React cache() déduplique les appels generateMetadata() + page() dans la même
// requête SSR malgré cache: "no-store" (un seul appel API au lieu de deux).
export const getPublicListing = cache(async (id: string): Promise<ListingDetail | null> => {
  try {
    // Règle produit : une annonce pending_admin reste visible par son créateur
    // et l'admin (Gate::allows('view')). Côté SSR il faut donc transmettre les
    // cookies de session + un referer sur le domaine stateful (Sinon Sanctum
    // ne résout pas l'utilisateur). Réponse spécifique à l'utilisateur =>
    // jamais mise dans le cache partagé Next (cache: no-store).
    const { cookies } = await import("next/headers");
    const cookieHeader = (await cookies()).toString();
    const baseHeaders: Record<string, string> = {
      Accept: "application/json",
      Host: "api-next.livrezone.com",
    };

    // no-store systématique : une réponse d'erreur figée en cache Next
    // (revalidate 60) afficherait 404 à tous les visiteurs pendant 60 s —
    // observé au démarrage du conteneur (fetch API en course au boot).
    const fetchOptions: RequestInit = cookieHeader
      ? {
          cache: "no-store",
          headers: { ...baseHeaders, Cookie: cookieHeader, Referer: SITE_URL },
        }
      : { cache: "no-store", headers: baseHeaders };

    // Un retry sur erreur réseau (boot conteneur, DNS…) : un simple échec
    // transitoire ne doit pas rendre notFound() sur la fiche.
    let data: ListingDetail | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(
          `${API_BASE}/api/listings/${encodeURIComponent(id)}`,
          fetchOptions,
        );
        if (!res.ok) return null;
        const json = await res.json();
        data = (json.data as ListingDetail) ?? null;
        break;
      } catch {
        if (attempt === 1) return null;
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
    return data;
  } catch {
    return null;
  }
});

export async function getPublicProfile(
  nickname: string
): Promise<PublicProfile | null> {
  try {
    const res = await fetch(`${API_BASE}/api/profiles/${encodeURIComponent(nickname)}`, {
      next: { revalidate: 300 },
      headers: { Accept: "application/json", Host: "api-next.livrezone.com" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.data ?? null;
  } catch {
    return null;
  }
}

export async function getReferenceData(): Promise<{ cities: CityRef[] }> {
  try {
    const res = await fetch(`${API_BASE}/api/reference-data`, {
      next: { revalidate: 3600 },
      headers: { Accept: "application/json", Host: "api-next.livrezone.com" },
    });
    if (!res.ok) throw new Error("reference-data error");
    const json = await res.json();
    return {
      cities: Array.isArray(json.cities) ? json.cities : [],
    };
  } catch {
    return { cities: [] };
  }
}