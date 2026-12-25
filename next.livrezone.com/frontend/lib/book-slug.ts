// Slugs canoniques (SEO catalogue, 06/09) : une seule source de vérité pour
// les liens cartes, les sitemaps XML et le canonical/redirect des pages détail.
// Toute variante de slug est redirigée vers ce canonical par la page concernée.

export function slugifyTitle(title: string | null | undefined, slice = 60): string {
  const slug = (title || "")
    .toLowerCase()
    .normalize("NFD")
    // Conserve les lettres Unicode (latin + arabe) et les chiffres ; retire
    // uniquement les diacritiques combinants (accents, tashkeel) et la ponctuation.
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slice > 0 ? slug.slice(0, slice).replace(/-+$/g, "") : slug;
}

/** Décode un segment d'URL potentiellement encodé (%D9%85…) sans jamais lever d'exception. */
export function safeDecodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Slug canonique d'une fiche livre : {id}-{isbn}-{titre-slugifié-60}. */
export function bookSlug(
  book: { id: number; isbn_13?: string | null; title?: string | null },
): string {
  const slug = slugifyTitle(book.title);
  return `${book.id}${book.isbn_13 ? "-" + book.isbn_13 : ""}${slug ? "-" + slug : ""}`;
}

export function bookHref(
  book: { id: number; isbn_13?: string | null; title?: string | null },
): string {
  return `/books/${bookSlug(book)}`;
}

/** Slug canonique d'une fiche annonce : {id}-{isbn|livre}-{titre-slugifié}. */
export function listingSlug(
  listing: { id: number; isbn_13?: string | null; title?: string | null },
): string {
  const slug = slugifyTitle(listing.title);
  return `${listing.id}-${listing.isbn_13 || "livre"}${slug ? "-" + slug : ""}`;
}
