"use client";

import React from "react";
import Link from "next/link";
import { Heart, ShoppingCart, MapPin, BookOpen, Clock } from "lucide-react";
import SmartCoverImage from "./SmartCoverImage";
import { useCommerce, type StoreListing } from "@/lib/commerce-store";
import { formatMadPrice, hasValidDiscount, toIntPrice } from "@/lib/price";
import { formatPublishedAgo } from "@/lib/date";

interface BookCardProps {
  title: string;
  author?: string | null;
  price: number;
  discountPrice?: number | null;
  cover?: string | null;
  condition?: "neuf" | "occas" | string | null;
  url: string;
  city?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  listingId?: number;
  listing?: Partial<StoreListing>;
}

export default function BookCard({
  title,
  author = null,
  price,
  discountPrice = null,
  cover = null,
  condition = null,
  url = "#",
  city = null,
  publishedAt = null,
  createdAt = null,
  listingId,
  listing,
}: BookCardProps) {
  const { isInWishlist, isInCart, toggleWishlist, addToCart } = useCommerce();
  const publishedLabel = formatPublishedAgo(publishedAt, createdAt);
  
  const numericPrice = toIntPrice(price) ?? 0;
  const numericDiscount = toIntPrice(discountPrice);
  const hasDiscount = hasValidDiscount(numericPrice, numericDiscount);

  // Listing construit pour les actions wishlist/panier (requiert un listingId).
  const targetListing: StoreListing | null = listingId
    ? {
        id: listingId,
        title,
        price: numericPrice,
        discountPrice: hasDiscount ? numericDiscount : null,
        cover: cover ?? null,
        city: city ?? null,
        ...(listing ?? {}),
      }
    : null;

  const isFav = listingId ? isInWishlist(listingId) : false;
  const isInCartBool = listingId ? isInCart(listingId) : false;

  const handleToggleFav = (e: React.MouseEvent) => {
    e.preventDefault();
    if (targetListing) toggleWishlist(targetListing);
  };

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    if (targetListing) addToCart(targetListing);
  };

  return (
    <article className="flex flex-col items-start bg-transparent font-sans group relative w-full">
      {/* Image Container */}
      <div className="relative w-full mb-3 block overflow-hidden rounded-md bg-gray-50 border border-gray-100 group-hover:shadow-md transition-shadow duration-300">
        
        {/* Badges */}
        {condition === "neuf" && (
          <div className="absolute left-2.5 top-2.5 z-10 rounded-xs bg-[#F97316] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow-xs transition-all duration-300 group-hover:-rotate-3 group-hover:scale-105 pointer-events-none">
            Neuf
          </div>
        )}
        {condition === "occas" && (
          <div className="absolute left-2.5 top-2.5 z-10 rounded-xs bg-teal-600 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow-xs transition-all duration-300 group-hover:-rotate-3 group-hover:scale-105 pointer-events-none">
            Occasion
          </div>
        )}

        {/* Cover Image with Link */}
        <Link href={url} prefetch={false} className="block relative w-full pb-[140%] overflow-hidden">
          {cover ? (
            <SmartCoverImage
              src={cover}
              alt={author ? `${title} par ${author} - LivreZone Maroc` : `${title} - LivreZone Maroc`}
              sizes="(max-width: 640px) 140px, (max-width: 1024px) 200px, 300px"
              className="object-contain p-3 scale-95 transition-transform duration-500 ease-out group-hover:scale-100"
            />
          ) : (
            <div className="absolute left-0 top-0 flex h-full w-full items-center justify-center bg-slate-100 text-slate-400 scale-95 transition-transform duration-500 ease-out group-hover:scale-100">
              <BookOpen className="h-10 w-10 stroke-1.25" />
            </div>
          )}
        </Link>

        {/* Hover Actions (Desktop overlay, translates up) */}
        <div className="absolute bottom-0 left-0 flex w-full transition-all duration-300 
                    translate-y-full opacity-0 pointer-events-none
                    group-hover:translate-y-0 group-hover:opacity-100 group-hover:pointer-events-auto">
          
          {/* Wishlist Button */}
          <button
            onClick={handleToggleFav}
            className={`flex h-10 w-10 flex-shrink-0 items-center justify-center border-r border-gray-100 transition-colors cursor-pointer ${
              isFav ? "bg-red-50 text-red-500" : "bg-white text-gray-800 hover:bg-gray-50 hover:text-red-500"
            }`}
            title={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
            aria-pressed={isFav}
          >
            <Heart className={`h-4.5 w-4.5 ${isFav ? "fill-red-500" : ""}`} />
          </button>

          {/* Add to Cart Button */}
          <button
            onClick={handleAddToCart}
            disabled={isInCartBool}
            className={`flex h-10 flex-grow items-center justify-center gap-2 text-xs font-semibold transition-colors ${
              isInCartBool
                ? "bg-emerald-100 text-emerald-700 cursor-not-allowed"
                : "bg-[#F97316]/90 hover:bg-[#F97316] backdrop-blur-md text-white cursor-pointer"
            }`}
            title={isInCartBool ? "Déjà dans le panier" : "Ajouter au panier"}
          >
            <ShoppingCart className="h-4 w-4" />
            {isInCartBool ? "Déjà au panier" : "Panier"}
          </button>
        </div>
      </div>

      {/* Info Container */}
      <div className="w-full px-1">
        {/* Title */}
        <h3 
          className="line-clamp-2 min-h-[40px] text-[15px] font-bold leading-tight text-gray-900 hover:text-[#6D28D9] transition-colors mb-1 w-full" 
          title={title}
        >
          <Link href={url} prefetch={false} className="hover:underline">
            {title.charAt(0).toUpperCase() + title.slice(1).toLowerCase()}
          </Link>
          {author && (
            <span className="block text-[12px] font-normal text-gray-500 mt-0.5 truncate">
              {author}
            </span>
          )}
        </h3>
        
        {/* Price Tag */}
        <div className="mt-1 flex items-baseline gap-2">
          {hasDiscount && numericDiscount !== null ? (
            <>
              <div className="text-[17px] font-black text-[#F97316]">
                {formatMadPrice(numericDiscount)} <span className="text-[10px] font-medium text-gray-600">MAD</span>
              </div>
              <div className="text-[12px] font-semibold text-gray-400 line-through">
                {formatMadPrice(numericPrice)}
              </div>
            </>
          ) : (
            <div className="text-[17px] font-black text-gray-950">
              {formatMadPrice(numericPrice)} <span className="text-[10px] font-medium text-gray-600">MAD</span>
            </div>
          )}
        </div>

        {/* City Location & Publication Age */}
        {(city || publishedLabel) && (
          <div className="mt-1.5 text-[11px] text-gray-500 flex items-center justify-between gap-2">
            {city ? (
              <div className="flex items-center gap-1 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <span className="truncate">{city}</span>
              </div>
            ) : (
              <span />
            )}
            {publishedLabel && (
              <div className="flex items-center gap-1 text-gray-400 shrink-0 whitespace-nowrap">
                <Clock className="w-3 h-3 text-gray-400 shrink-0" />
                <span>{publishedLabel}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
