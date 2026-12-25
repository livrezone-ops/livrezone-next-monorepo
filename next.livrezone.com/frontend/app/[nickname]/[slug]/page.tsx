import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { listingSlug, safeDecodeSlug } from "@/lib/book-slug";
import ListingDetailFetcher from "./ListingDetailFetcher";
import { getPublicListing, resolveListingCover, resolveListingGallery, type ListingImage } from "@/lib/listings-api";
import { toJsonLd } from "@/lib/safe-json-ld";
import { effectivePrice, formatMadPrice } from "@/lib/price";
import { TEMPLATE_VERSION } from "@/lib/og-cache";

export const dynamic = 'force-dynamic';

import { SITE_URL } from "@/lib/site-url";

interface PageProps {
  params: Promise<{
    nickname: string;
    slug: string;
  }>;
}

interface Listing {
  id: number;
  user_id: number;
  status?: string;
  published_ago?: string | null;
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
  images?: ListingImage[];
  isbn_13?: string | null;
  user: {
    id: number;
    name: string;
    profile?: {
      nickname: string;
      phone?: string | null;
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
  } | null;
  category?: {
    name_fr: string;
    parent?: { name_fr: string } | null;
  } | null;
  level?: { name_fr: string; code?: string } | null;
  subject?: { name_fr: string; code?: string } | null;
}

function resolveCoverUrl(listing: Listing): string | null {
  // Même chaîne que ListingDetailsCard (lib/listings-api) : couverture
  // catalogue réelle (cover_path présent) > upload user (URL ou
  // cover_path → /storage) > fallbacks (catalogue externe, source externe).
  // Utilisée pour l'image OpenGraph.
  return resolveListingCover(listing);
}

function buildTitle(listing: Listing): string {
  const isbn = listing.book?.isbn_13 || listing.isbn_13;
  // Le template de title du layout ajoute « | LivreZone » — ne pas le doubler.
  if (isbn) {
    return `${listing.title} (ISBN: ${isbn})`;
  }
  return listing.title;
}

function buildDescription(listing: Listing): string {
  const base =
    listing.description && listing.description.trim()
      ? listing.description.trim()
      : `Achetez ${listing.title} sur LivreZone.`;
  return base.length > 160 ? `${base.slice(0, 157)}...` : base;
}

function buildSocialTitle(listing: Listing): string {
  return `${listing.title} — ${formatMadPrice(effectivePrice(listing.price, listing.discount_price))} MAD`;
}

function buildSocialDescription(listing: Listing): string {
  const label =
    listing.book_condition === "neuf"
      ? "Neuf"
      : listing.book_condition === "occas"
        ? "Occasion"
        : null;
  const isbn = listing.book?.isbn_13 || listing.isbn_13;
  const parts = [
    label,
    isbn ? `ISBN ${isbn}` : null,
    listing.user?.profile?.nickname ? `Vendu par @${listing.user.profile.nickname}` : null,
  ].filter(Boolean);
  const base = `${parts.join(" · ")}${parts.length ? " — " : ""}${buildDescription(listing)}`;
  return base.length > 200 ? `${base.slice(0, 197)}...` : base;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { nickname, slug } = await params;
  const match = slug.match(/^(\d+)-(.*)$/);
  if (!match) {
    return { title: "Annonce introuvable" };
  }

  const listing = await getPublicListing(match[1]);
  if (!listing) {
    return { title: "Annonce introuvable" };
  }

  // Canonical depuis les données (SEO 06/09) — même format que le lien Telegram
  // admin (id-isbn-titre). Les variantes de slug sont 308 vers ce canonical.
  const canonicalSlug = listingSlug(listing);
  const canonical = encodeURI(`${SITE_URL}/${nickname}/${canonicalSlug}`);
  const title = buildTitle(listing);
  const description = buildDescription(listing);
  // Pour WhatsApp (crawler WhatsApp/...), on sert la photo de couverture brute
  // convertie en JPEG universel (?mode=cover), plus adaptée à la miniature carrée.
  // Pour Facebook / LinkedIn / X, on sert la maquette OG v11 PNG (1200×630).
  const reqHeaders = await headers();
  const userAgent = reqHeaders.get("user-agent") || "";
  const isWhatsApp = /whatsapp/i.test(userAgent);
  const hasCover = Boolean(resolveCoverUrl(listing));
  const useCoverOnly = isWhatsApp && hasCover;

  const ogVersion = listing.updated_at
    ? `${TEMPLATE_VERSION}-${listing.updated_at.replace(/[^0-9]/g, "").slice(0, 12)}`
    : TEMPLATE_VERSION;
  const socialImage = useCoverOnly
    ? `${SITE_URL}/api/og/listing/${listing.id}?mode=cover&v=${ogVersion}`
    : `${SITE_URL}/api/og/listing/${listing.id}?v=${ogVersion}`;
  const socialTitle = buildSocialTitle(listing);
  const socialDescription = buildSocialDescription(listing);

  const ogImageEntry = useCoverOnly
    ? {
        url: socialImage,
        secureUrl: socialImage,
        type: "image/jpeg",
        alt: `${listing.title} — LivreZone`,
      }
    : {
        url: socialImage,
        secureUrl: socialImage,
        type: "image/png",
        width: 1200,
        height: 630,
        alt: `${listing.title} — LivreZone`,
      };

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title: socialTitle,
      description: socialDescription,
      type: "book",
      locale: "fr_MA",
      siteName: "LivreZone",
      url: canonical,
      images: [ogImageEntry],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description: socialDescription,
      images: [socialImage],
    },
    robots: { index: true, follow: true },
  };
}

function buildBreadcrumbJsonLd(listing: Listing, slug: string) {
  const sellerNickname =
    listing.user.profile?.nickname || `utilisateur-${listing.user_id}`;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Annonces", item: `${SITE_URL}/annonces` },
      {
        "@type": "ListItem",
        position: 3,
        name: `Bibliothèque de @${sellerNickname}`,
        item: `${SITE_URL}/${sellerNickname}`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: listing.title,
        item: `${SITE_URL}/${sellerNickname}/${slug}`,
      },
    ],
  };
}

function buildBookJsonLd(listing: Listing, slug: string): Record<string, unknown> {
  const sellerNickname =
    listing.user.profile?.nickname || `utilisateur-${listing.user_id}`;
  const canonical = encodeURI(`${SITE_URL}/${sellerNickname}/${slug}`);
  const price = effectivePrice(listing.price, listing.discount_price);
  const gallery = resolveListingGallery(listing);

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: listing.title,
    description: listing.description || undefined,
    url: canonical,
    image: gallery.length > 0 ? gallery : undefined,
    inLanguage: "fr",
    isbn: listing.book?.isbn_13 || listing.isbn_13 || undefined,
    offers: {
      "@type": "Offer",
      url: canonical,
      priceCurrency: "MAD",
      price,
      itemCondition:
        listing.book_condition === "neuf"
          ? "https://schema.org/NewCondition"
          : "https://schema.org/UsedCondition",
      availability: "https://schema.org/InStock",
      seller: {
        "@type": "Person",
        name: listing.user.profile?.nickname || listing.user.name,
      },
    },
  };

  if (listing.book?.authors && listing.book.authors.length > 0) {
    jsonLd.author = listing.book.authors.map((author) => ({
      "@type": "Person",
      name: author,
    }));
  } else if (listing.author) {
    jsonLd.author = [{ "@type": "Person", name: listing.author }];
  }
  const publisher = listing.book?.publisher || listing.publisher;
  if (publisher) {
    jsonLd.publisher = { "@type": "Organization", name: publisher };
  }
  if (listing.book?.publication_date) {
    jsonLd.datePublished = listing.book.publication_date;
  }
  if (listing.book?.page_count) {
    jsonLd.numberOfPages = listing.book.page_count;
  }

  return jsonLd;
}

export default async function ListingPage({ params }: PageProps) {
  const { nickname, slug } = await params;

  const match = slug.match(/^(\d+)-(.*)$/);
  if (!match) return notFound();

  const listing = await getPublicListing(match[1]);
  if (!listing) return notFound();

  // Normalisation du slug (SEO 06/09) : variantes 308 vers le canonique.
  // Décodage préalable : Next peut fournir les segments arabes percent-encodés.
  const canonicalSlug = listingSlug(listing);
  if (safeDecodeSlug(slug) !== canonicalSlug) {
    permanentRedirect(`/${nickname}/${encodeURIComponent(canonicalSlug)}`);
  }

  return (
    <>
      <ListingDetailFetcher id={match[1]} initialListing={listing} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd(buildBreadcrumbJsonLd(listing, canonicalSlug)),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd(buildBookJsonLd(listing, canonicalSlug)),
        }}
      />
    </>
  );
}