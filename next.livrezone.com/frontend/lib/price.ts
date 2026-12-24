/** Parse un prix (number ou chaîne JSON) en nombre fini, ou null. */
export function toNumericPrice(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

/** Normalise un prix d'annonce en entier MAD, ou null si absent/invalide. */
export function toIntPrice(val: number | string | null | undefined): number | null {
  const n = toNumericPrice(val);
  return n !== null ? Math.round(n) : null;
}

/** Vérifie qu'un prix réduit existe et reste strictement inférieur au prix normal. */
export function hasValidDiscount(
  price: number | string | null | undefined,
  discountPrice: number | string | null | undefined,
): boolean {
  const p = toIntPrice(price);
  const d = toIntPrice(discountPrice);
  return p !== null && d !== null && d >= 0 && d < p;
}

/** Prix effectif (entier MAD) : prix réduit si valide, sinon prix normal. */
export function effectivePrice(
  price: number | string | null | undefined,
  discountPrice: number | string | null | undefined,
): number {
  const p = toIntPrice(price) ?? 0;
  const d = toIntPrice(discountPrice);
  return d !== null && d >= 0 && d < p ? d : p;
}

/** Calcule le pourcentage entier de remise (0 si pas de remise valide). */
export function calcDiscountPercent(
  price: number | string | null | undefined,
  discountPrice: number | string | null | undefined,
): number {
  const p = toIntPrice(price);
  const d = toIntPrice(discountPrice);
  if (!p || p <= 0 || d === null || d < 0 || d >= p) return 0;
  return Math.round((1 - d / p) * 100);
}

/** Formate un prix d'annonce en entier sans « ,00 » (ex: 50, 101, 1 250). */
export function formatMadPrice(val: number | string | null | undefined): string {
  const n = toIntPrice(val) ?? 0;
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n);
}
