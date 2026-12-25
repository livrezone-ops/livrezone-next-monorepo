"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  Heart, ShoppingCart, Share2, Phone, MessageSquare,
  Truck, MapPin, Star, BookOpen, Clock,
  MessageCircle, Copy, X, Store, CheckCircle, ChevronLeft, ChevronRight
} from "lucide-react";
import SmartCoverImage from "@/components/SmartCoverImage";
import { resolveListingCover, resolveListingGallery, type ListingImage } from "@/lib/listings-api";
import { useCommerce } from "@/lib/commerce-store";
import { useToast } from "@/components/Toast";
import { trackEvent } from "@/lib/analytics";
import { calcDiscountPercent, formatMadPrice, hasValidDiscount, toIntPrice } from "@/lib/price";
import { formatPublishedAgo } from "@/lib/date";

interface Listing {
  id: number;
  title: string;
  author?: string | null;
  publisher?: string | null;
  isbn_13?: string | null;
  description: string;
  book_condition: string;
  price: number;
  discount_price?: number | null;
  published_at?: string | null;
  created_at?: string | null;
  published_ago?: string | null;
  cover_path?: string | null;
  cover_url?: string | null;
  cover_source_url?: string | null;
  images?: ListingImage[];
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
      city?: {
        name: string;
      } | null;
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
    parent?: {
      name_fr: string;
    } | null;
  } | null;
  level?: {
    name_fr: string;
    code?: string;
  } | null;
  subject?: {
    name_fr: string;
    code?: string;
  } | null;
}

interface ListingDetailsCardProps {
  listing: Listing;
}

export default function ListingDetailsCard({ listing }: ListingDetailsCardProps) {
  const [activeTab, setActiveTab] = useState<"description" | "details">("description");
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  // Ne charge initialement que la photo principale (#0) ; les autres slides
  // pleine taille sont montées à la demande (survol, clic, swipe).
  const [loadedSlides, setLoadedSlides] = useState<Set<number>>(() => new Set([0]));
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const { success } = useToast();
  const { isInWishlist, isInCart, toggleWishlist, addToCart } = useCommerce();
  const isFav = isInWishlist(listing.id);
  const isInCartBool = isInCart(listing.id);

  const originalPrice = toIntPrice(listing.price) ?? 0;
  const discountPrice = toIntPrice(listing.discount_price);
  const isDiscounted = hasValidDiscount(originalPrice, discountPrice);
  const price = isDiscounted && discountPrice !== null ? discountPrice : originalPrice;

  // Calculate discount percentage
  const discountPct = calcDiscountPercent(originalPrice, discountPrice);

  // Format phone & WhatsApp detection
  const rawPhone = listing.user.profile?.phone || "";
  let cleanPhone = rawPhone.replace(/[^0-9]/g, "");
  if (cleanPhone.startsWith("0")) {
    cleanPhone = "212" + cleanPhone.substring(1);
  }
  // Détection automatique : les numéros fixes marocains (05...) n'ont pas WhatsApp
  const isLandline = cleanPhone ? /^(?:05|2125|5\d{8})/.test(cleanPhone) : false;
  const hasWhatsapp = listing.user.profile?.has_whatsapp !== false && !isLandline && Boolean(cleanPhone);

  const formatDelivery = (opt?: string | null) => {
    if (!opt || opt === "selon destination") return "Selon destination";
    if (opt === "oui") return "Assure la livraison";
    if (opt === "non") return "Pas de livraison";
    return opt;
  };

  // Predefined share text
  const shareText = `📚 *${listing.title}*\n💰 Prix : ${price} MAD\nDécouvrez ce livre sur LivreZone ici 👇\n`;
  const shareUrl = typeof window !== "undefined" ? window.location.href : "";

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl).then(() => {
      success("Lien copié dans le presse-papiers !");
      setShareOpen(false);
    });
  };

  const handleFacebookShare = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank");
    setShareOpen(false);
  };

  const handleWhatsAppShare = () => {
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText + shareUrl)}`, "_blank");
    setShareOpen(false);
  };

  const formatPubDate = (dateStr?: string | null) => {
    if (!dateStr) return "N/A";
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString("fr-FR");
    } catch {
      return dateStr;
    }
  };

  const authors =
    listing.book?.authors && listing.book.authors.length > 0
      ? listing.book.authors.join(", ")
      : listing.author || null;
  const publisher = listing.book?.publisher || listing.publisher || null;
  const isbn = listing.book?.isbn_13 || listing.isbn_13 || null;
  const pubDate = listing.book?.publication_date
    ? formatPubDate(listing.book.publication_date)
    : null;
  const pageCount = listing.book?.page_count || null;

  const isApplicableValue = (val?: string | null, code?: string) => {
    if (!val) return false;
    const trimmed = val.trim();
    if (!trimmed || trimmed.toLowerCase() === "non applicable" || trimmed === "N/A") {
      return false;
    }
    if (code === "NON_APPLICABLE") return false;
    return true;
  };

  const detailRows = [
    { label: "Auteur", value: authors },
    { label: "Éditeur", value: publisher },
    { label: "Publication", value: pubDate && pubDate !== "N/A" ? pubDate : null },
    { label: "Pages", value: pageCount ? String(pageCount) : null },
    {
      label: "Matière",
      value: isApplicableValue(listing.subject?.name_fr, listing.subject?.code)
        ? listing.subject!.name_fr
        : null,
    },
    {
      label: "Catégorie",
      value: isApplicableValue(listing.category?.name_fr)
        ? listing.category!.name_fr
        : null,
    },
    {
      label: "Niveau",
      value: isApplicableValue(listing.level?.name_fr, listing.level?.code)
        ? listing.level!.name_fr
        : null,
    },
  ].filter((row): row is { label: string; value: string } => Boolean(row.value));
  // Chaîne partagée (lib/listings-api) : couverture catalogue réelle (book.cover_path)
  // en #1 > photo vendeur / galerie supplémentaire.
  const coverUrl = resolveListingCover(listing);
  const gallery = resolveListingGallery(listing);
  const safeImageIndex = activeImageIndex < gallery.length ? activeImageIndex : 0;
  const activeImageUrl = gallery[safeImageIndex] ?? coverUrl;
  const showGalleryControls = gallery.length > 1;
  // Repli affiché en <img> natif si la source principale échoue
  // (SmartCoverImage) : upload user, puis source externe.
  const fallbackCover =
    listing.cover_url
      || (listing.cover_path
        ? `https://api-next.livrezone.com/storage/${listing.cover_path}`
        : null)
      || listing.cover_source_url
      || null;

  const ensureSlideLoaded = (index: number) => {
    setLoadedSlides((prev) => {
      const candidates = [index - 1, index, index + 1].filter(
        (i) => i >= 0 && i < gallery.length,
      );
      if (candidates.every((i) => prev.has(i))) return prev;
      const next = new Set(prev);
      for (const i of candidates) next.add(i);
      return next;
    });
  };

  const goToImage = (index: number) => {
    const clamped = Math.max(0, Math.min(gallery.length - 1, index));
    ensureSlideLoaded(clamped);
    setActiveImageIndex(clamped);
    const track = carouselRef.current;
    if (track && track.clientWidth > 0) {
      track.scrollTo({
        left: clamped * track.clientWidth,
        behavior: "smooth",
      });
    }
  };

  const handleCarouselScroll = () => {
    const track = carouselRef.current;
    if (!track || track.clientWidth <= 0) return;
    const nextIndex = Math.round(track.scrollLeft / track.clientWidth);
    const clamped = Math.max(0, Math.min(gallery.length - 1, nextIndex));
    ensureSlideLoaded(clamped);
    if (clamped !== activeImageIndex) {
      setActiveImageIndex(clamped);
    }
  };

  const handlePrevImage = () => {
    goToImage(safeImageIndex <= 0 ? gallery.length - 1 : safeImageIndex - 1);
  };

  const handleNextImage = () => {
    goToImage(safeImageIndex >= gallery.length - 1 ? 0 : safeImageIndex + 1);
  };

  const sellerNickname = listing.user.profile?.nickname || `utilisateur-${listing.user.id}`;
  const sellerPath = `/${sellerNickname}`;

  const handleToggleFav = () => {
    toggleWishlist({
      id: listing.id,
      title: listing.title,
      price: originalPrice,
      discountPrice: isDiscounted ? discountPrice : null,
      cover: coverUrl ?? null,
      isbn: listing.book?.isbn_13 ?? null,
      user_id: listing.user.id,
      sellerNickname,
      city: listing.user.profile?.city?.name ?? null,
    });
  };

  const handleAddToCart = () => {
    addToCart({
      id: listing.id,
      title: listing.title,
      price: originalPrice,
      discountPrice: isDiscounted ? discountPrice : null,
      cover: coverUrl ?? null,
      isbn: listing.book?.isbn_13 ?? null,
      user_id: listing.user.id,
      sellerNickname,
      city: listing.user.profile?.city?.name ?? null,
    });
  };

  return (
    <div className="max-w-6xl mx-auto font-sans text-gray-800">
      
      {/* Top Details Grid */}
      <div className="flex flex-col md:flex-row gap-8 md:gap-12 mb-12">
        
        {/* Left Column: Cover Preview & Gallery */}
        <div className="w-full md:w-5/12 flex-shrink-0">
          <div className="relative w-full pb-[135%] bg-gradient-to-b from-slate-50/70 to-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden group">
            {/* Condition Diagonal Corner Ribbon (45°) */}
            {listing.book_condition === "neuf" && (
              <div className="absolute -left-14 top-7 z-10 w-48 -rotate-45 bg-emerald-600 py-2 text-center text-xs sm:text-[13px] font-black uppercase tracking-widest text-white shadow-md select-none pointer-events-none">
                Neuf
              </div>
            )}
            {listing.book_condition === "occas" && (
              <div className="absolute -left-14 top-7 z-10 w-48 -rotate-45 bg-[#6D28D9] py-2 text-center text-xs sm:text-[13px] font-black uppercase tracking-widest text-white shadow-md select-none pointer-events-none">
                Occasion
              </div>
            )}

            {showGalleryControls && (
              <>
                <span className="absolute right-3 top-3 z-10 rounded-full bg-slate-900/70 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-xs select-none pointer-events-none">
                  {safeImageIndex + 1} / {gallery.length}
                </span>
                {/* Flèches réservées au desktop (sur mobile, navigation par glissement) */}
                <button
                  type="button"
                  onClick={handlePrevImage}
                  aria-label="Image précédente"
                  className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-10 h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md border border-slate-200/80 hover:bg-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleNextImage}
                  aria-label="Image suivante"
                  className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-10 h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md border border-slate-200/80 hover:bg-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                {/* Indicateurs de pagination discrets sur mobile */}
                <div
                  className="flex sm:hidden absolute bottom-3 left-1/2 -translate-x-1/2 z-10 items-center gap-1.5 rounded-full bg-slate-900/35 px-2.5 py-1.5 backdrop-blur-xs pointer-events-none"
                  aria-hidden="true"
                >
                  {gallery.map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 rounded-full transition-all duration-200 ${
                        idx === safeImageIndex ? "w-4 bg-white" : "w-1.5 bg-white/55"
                      }`}
                    />
                  ))}
                </div>
              </>
            )}

            {showGalleryControls ? (
              <div
                ref={carouselRef}
                onScroll={handleCarouselScroll}
                onMouseEnter={() => ensureSlideLoaded(safeImageIndex)}
                onTouchStart={() => ensureSlideLoaded(safeImageIndex)}
                style={{ scrollbarWidth: "none" }}
                className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory scroll-smooth overscroll-x-contain [&::-webkit-scrollbar]:hidden"
              >
                {gallery.map((imgUrl, idx) => (
                  <div
                    key={`${imgUrl}-${idx}`}
                    className="relative h-full w-full shrink-0 snap-center select-none bg-slate-50/40"
                  >
                    {(idx === 0 || loadedSlides.has(idx)) ? (
                      <SmartCoverImage
                        src={imgUrl}
                        fallbackSrc={idx === 0 && fallbackCover !== imgUrl ? fallbackCover : null}
                        alt={
                          idx === 0
                            ? `Couverture du livre ${listing.title} - LivreZone Maroc`
                            : `Photo ${idx + 1} de ${listing.title} - LivreZone Maroc`
                        }
                        className="object-contain p-6 sm:p-8 select-none"
                        sizes="(max-width: 768px) 100vw, 40vw"
                        priority={idx === 0}
                      />
                    ) : (
                      <div className="absolute inset-0 animate-pulse bg-slate-100/70" aria-hidden="true" />
                    )}
                  </div>
                ))}
              </div>
            ) : activeImageUrl ? (
              <SmartCoverImage
                key={activeImageUrl}
                src={activeImageUrl}
                fallbackSrc={fallbackCover !== activeImageUrl ? fallbackCover : null}
                alt={`Couverture du livre ${listing.title} - LivreZone Maroc`}
                className="object-contain p-6 sm:p-8 transition-transform duration-500 ease-out group-hover:scale-105"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50 text-slate-400">
                <BookOpen className="h-16 w-16 mb-2 stroke-1 text-slate-300" />
                <span className="text-xs font-semibold text-slate-400">Couverture indisponible</span>
              </div>
            )}
          </div>

          {showGalleryControls && (
            <div className="grid grid-cols-5 gap-2 mt-3" role="tablist" aria-label="Galerie de l'annonce">
              {gallery.map((imgUrl, idx) => {
                const isActive = idx === safeImageIndex;
                return (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Afficher la photo ${idx + 1}`}
                    onClick={() => goToImage(idx)}
                    className={`relative aspect-[3/4] rounded-lg overflow-hidden bg-slate-50 border transition-all cursor-pointer ${
                      isActive
                        ? "border-[#6D28D9] ring-2 ring-[#6D28D9]/40 shadow-xs"
                        : "border-slate-200 opacity-75 hover:opacity-100 hover:border-slate-300"
                    }`}
                  >
                    <SmartCoverImage
                      src={imgUrl}
                      alt={`Miniature ${idx + 1} de ${listing.title}`}
                      className="object-cover"
                      sizes="96px"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Listing Metadata */}
        <div className="w-full md:w-7/12 flex flex-col">
          {/* Title */}
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-gray-950 tracking-tight leading-[1.2] mb-3">
            {listing.title}
          </h1>

          {/* Author & ISBN Specs */}
          <div className="flex flex-wrap items-center gap-y-1.5 gap-x-3 text-xs sm:text-sm text-gray-600 mb-4 pb-4 border-b border-gray-100">
            {authors && (
              <div>
                Par <span className="font-bold text-gray-900">{authors}</span>
              </div>
            )}
            {authors && isbn && (
              <span className="text-gray-300">•</span>
            )}
            {isbn && (
              <div className="text-gray-500">
                ISBN : <span className="font-mono font-bold text-gray-800">{isbn}</span>
              </div>
            )}
          </div>

          {/* Price Box */}
          <div className="my-2 p-5 rounded-2xl bg-gradient-to-br from-slate-50 via-white to-violet-50/30 border border-slate-200/80 shadow-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-black text-gray-950 tracking-tight">
                  {formatMadPrice(price)}
                </span>
                <span className="text-lg font-bold text-gray-600">MAD</span>
                {isDiscounted && (
                  <>
                    <span className="text-base text-gray-400 line-through font-medium ml-1">
                      {formatMadPrice(originalPrice)} MAD
                    </span>
                    <span className="ml-1 bg-emerald-100 text-emerald-800 text-xs font-black px-2.5 py-0.5 rounded-full uppercase">
                      -{discountPct}%
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200/80 text-xs font-bold uppercase tracking-wider">
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Disponible</span>
              </div>
            </div>

            <div className="mt-3.5 pt-3.5 border-t border-slate-200/60 flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-gray-500 font-medium">État du livre :</span>
                {listing.book_condition === "neuf" ? (
                  <span className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">Neuf</span>
                ) : (
                  <span className="font-bold text-violet-700 bg-violet-50 border border-violet-200/80 px-2.5 py-0.5 rounded-full">Occasion</span>
                )}
              </div>
              {(() => {
                const publishedLabel =
                  formatPublishedAgo(listing.published_at, listing.created_at) ||
                  listing.published_ago;
                return publishedLabel ? (
                  <span className="inline-flex items-center gap-1 text-gray-500">
                    <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span>Publié {publishedLabel}</span>
                  </span>
                ) : null;
              })()}
            </div>
          </div>

          {/* Delivery & Location Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-4">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="w-10 h-10 rounded-lg bg-violet-100/80 text-[#6D28D9] flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Livraison</div>
                <div className="text-xs sm:text-sm font-bold text-gray-900">
                  {formatDelivery(listing.user.profile?.delivery_option)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="w-10 h-10 rounded-lg bg-amber-100/80 text-[#F97316] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Ville du vendeur</div>
                <div className="text-xs sm:text-sm font-bold text-gray-900">{listing.user.profile?.city?.name || "Maroc"}</div>
              </div>
            </div>
          </div>

          {/* Actions (Favoris / Panier / Partager) toujours sur la même ligne */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 my-3 text-xs font-bold w-full">
            <button
              onClick={handleToggleFav}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border transition-all cursor-pointer truncate ${
                isFav 
                  ? "bg-red-50 border-red-200 text-red-600 shadow-xs" 
                  : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300"
              }`}
              aria-pressed={isFav}
              title={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
            >
              <Heart className={`w-4 h-4 shrink-0 ${isFav ? "fill-red-500 text-red-500" : ""}`} />
              <span className="truncate">Favoris</span>
            </button>

            {isInCartBool ? (
              <span 
                className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold truncate"
                title="Déjà dans votre panier"
              >
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">Au panier</span>
              </span>
            ) : (
              <button
                onClick={handleAddToCart}
                className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-[#F97316]/5 hover:border-[#F97316] hover:text-[#F97316] transition-all cursor-pointer truncate"
                title="Ajouter ce livre à votre panier"
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span className="truncate">Panier</span>
              </button>
            )}
            
            <div className="relative w-full">
              <button 
                onClick={() => setShareOpen(!shareOpen)}
                className="flex items-center justify-center gap-1.5 w-full py-2.5 px-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-all cursor-pointer focus:outline-none truncate"
                title="Partager cette annonce"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span className="truncate">Partager</span>
              </button>
              {shareOpen && (
                <div className="absolute right-0 sm:left-0 top-full mt-2 w-48 bg-white border border-gray-100 shadow-xl rounded-xl z-20 py-1.5 text-xs text-black animate-in fade-in slide-in-from-top-2 duration-150">
                  <button 
                    onClick={handleFacebookShare}
                    className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-[#1877F2] font-semibold items-center gap-2 cursor-pointer"
                  >
                    <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24"><path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c4.56-.93 8-4.96 8-9.75z"/></svg> Facebook
                  </button>
                  <button 
                    onClick={handleWhatsAppShare}
                    className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-[#25D366] font-semibold items-center gap-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" /> WhatsApp
                  </button>
                  <button 
                    onClick={handleCopyLink}
                    className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-gray-700 font-semibold items-center gap-2 border-t border-gray-50 mt-1 pt-2 cursor-pointer"
                  >
                    <Copy className="w-4 h-4" /> Copier le lien
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Seller / Contact Card */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-slate-50 via-white to-slate-50 border border-slate-200/90 shadow-sm mt-4">
            {/* Seller Header */}
            <div className="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-full bg-[#1a0a40] text-white flex items-center justify-center font-black text-lg shadow-xs shrink-0 uppercase">
                  {(listing.user.profile?.nickname || listing.user.name).charAt(0)}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Vendeur</div>
                  <Link 
                    href={sellerPath} 
                    className="text-base sm:text-lg font-black text-gray-900 hover:text-[#6D28D9] transition-colors truncate block"
                  >
                    {listing.user.profile?.nickname || listing.user.name}
                  </Link>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  <span className="font-bold text-gray-900 text-xs leading-none">
                    {listing.user.profile?.rating_count && listing.user.profile.rating_count > 0
                      ? Number(listing.user.profile.rating_average ?? 0).toFixed(1)
                      : "Nouveau"}
                  </span>
                  {listing.user.profile?.rating_count && listing.user.profile.rating_count > 0 && (
                    <span className="text-gray-400 text-[10px] font-medium">
                      ({listing.user.profile.rating_count})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Contact Actions */}
            <div className="space-y-2.5">
              {/* WhatsApp Primary Button (Masqué si numéro fixe ou has_whatsapp === false) */}
              {hasWhatsapp && (
                <a
                  href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent("Bonjour, je suis intéressé par votre annonce sur LivreZone : " + listing.title)}%0A${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent("contact-whatsapp", { context: "listing", listing_id: listing.id })}
                  className="w-full h-12 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white text-sm font-bold shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <MessageCircle className="w-5 h-5 fill-current" />
                  <span>Contacter sur WhatsApp</span>
                </a>
              )}

              {/* Phone & Chat Secondary Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => { setShowPhoneModal(true); trackEvent("contact-call", { context: "listing", listing_id: listing.id }); }}
                  className="h-11 rounded-xl bg-white border border-gray-300 text-gray-800 hover:bg-gray-50 hover:border-gray-400 text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
                >
                  <Phone className="w-4 h-4 text-gray-600" />
                  <span>Téléphone</span>
                </button>

                <Link
                  href={`/chat?user=${listing.user.id}`}
                  onClick={() => trackEvent("contact-message", { context: "listing", listing_id: listing.id })}
                  className="h-11 rounded-xl bg-white border border-gray-300 text-gray-800 hover:bg-gray-50 hover:border-gray-400 text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
                >
                  <MessageSquare className="w-4 h-4 text-gray-600" />
                  <span>Message</span>
                </Link>
              </div>

              {/* Visit Shop Link */}
              <Link
                href={sellerPath}
                className="mt-3 flex items-center justify-center w-full py-2.5 text-xs font-bold text-[#6D28D9] hover:text-violet-900 transition-colors"
              >
                <Store className="w-4 h-4 mr-1.5" />
                <span>Voir toutes les annonces de ce vendeur &rarr;</span>
              </Link>
            </div>
          </div>

        </div>
      </div>

      {/* Tabs Panel */}
      <div className="border-t border-gray-200 pt-2 mt-12">
        <div className="flex border-b border-gray-100 gap-2">
          <button 
            onClick={() => setActiveTab("description")}
            className={`px-6 py-3.5 text-sm font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === "description" 
                ? "border-[#6D28D9] text-[#6D28D9]" 
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            Description
          </button>
          <button 
            onClick={() => setActiveTab("details")}
            className={`px-6 py-3.5 text-sm font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === "details" 
                ? "border-[#6D28D9] text-[#6D28D9]" 
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            Caractéristiques du livre
          </button>
        </div>

        <div className="py-8">
          {activeTab === "description" ? (
            <div className="text-sm text-gray-700 leading-relaxed max-w-4xl whitespace-pre-line bg-slate-50/50 p-6 rounded-2xl border border-slate-100">
              {listing.description || <p className="italic text-gray-400">Aucune description fournie par le vendeur.</p>}
            </div>
          ) : (
            <div className="max-w-xl bg-slate-50/50 p-6 rounded-2xl border border-slate-100">
              <table className="w-full text-left text-sm border-collapse">
                <tbody>
                  {detailRows.map((row) => (
                    <tr key={row.label} className="border-b border-gray-100 last:border-0">
                      <th className="py-3 font-semibold text-gray-400 w-1/3 align-top">{row.label}</th>
                      <td className="py-3 font-bold text-gray-900 w-2/3">{row.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Phone Call Modal Overlay */}
      {showPhoneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="relative w-full max-w-sm p-4 mx-auto animate-in zoom-in-95 duration-200">
            <div className="relative bg-white shadow-2xl rounded-xl border-t-4 border-[#1a0a40] overflow-hidden">
              <button 
                onClick={() => setShowPhoneModal(false)}
                className="absolute top-3 right-3 text-gray-400 hover:text-gray-900 focus:outline-none p-1"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="p-6 text-center">
                <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 bg-gray-50 text-[#1a0a40]">
                  <Phone className="w-6 h-6" />
                </div>
                <h3 className="mb-2 text-lg font-bold text-gray-900">Contact Téléphonique</h3>
                <p className="mb-6 text-xs text-gray-500 leading-normal">
                  Vous pouvez appeler le vendeur directement sur son numéro de téléphone marocain :
                </p>
                
                <div className="text-xl font-black tracking-wider text-gray-900 mb-6 bg-gray-50 py-3 rounded-lg border border-gray-100 font-mono">
                  {listing.user.profile?.phone || "Numéro non renseigné"}
                </div>
                
                <div className="flex gap-3">
                  <button 
                    onClick={() => setShowPhoneModal(false)}
                    className="w-1/2 py-2.5 rounded-lg text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 transition-colors cursor-pointer"
                  >
                    Fermer
                  </button>
                  {listing.user.profile?.phone ? (
                    <a 
                      href={`tel:${listing.user.profile.phone}`}
                      className="w-1/2 py-2.5 rounded-lg text-xs font-bold text-white hover:opacity-90 flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
                      style={{ backgroundColor: "#1a0a40" }}
                    >
                      <Phone className="h-3.5 w-3.5" />
                      Appeler
                    </a>
                  ) : (
                    <button 
                      disabled
                      className="w-1/2 py-2.5 rounded-lg text-xs font-bold text-gray-400 bg-gray-100 border border-gray-200 cursor-not-allowed"
                    >
                      Indisponible
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
