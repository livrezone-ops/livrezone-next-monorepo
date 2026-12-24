// Template HTML/CSS de la carte OG — Version v12 (modernisée, haute lisibilité Facebook).
// - Fond contrasté dégradé sombre (#1a0a40 -> #2e1065) avec halos d'ambiance.
// - Pilule logo officielle LivreZone + pilule d'état 2D (NEUF #F97316 / OCCASION #0d9488) sur couverture.
// - Titre blanc net + auteur & ville (icônes SVG inline, zéro emoji).
// - Prix orange géant en Dh (+ ancien prix barré agrandi & PROMO), sans faux bouton ni URL dans l'image.
// - Couverture complète à droite NON coupée, ombre douce naturelle et inclinaison légère (<= 4 deg).
//
// Rendu par Chromium headless (lib/og-render.ts) : viewport 1200×630 @2x -> 2400×1260,
// puis pré-réduction Lanczos3 1200×630 en PNG optimisé côté cache (v11).
// Zéro requête réseau du navigateur : polices Noto Sans et couverture embarquées en data URI.

import { loadNotoFontsCss } from "@/lib/noto-fonts";

export interface OgCardData {
  title: string;
  /** Prix affiché (discount_price si présent) — 0 = pas de bloc prix. */
  price: number;
  /** Prix d'origine, barré, uniquement si discount_price est appliqué. */
  originalPrice?: number | null;
  condition?: string | null;
  isbn?: string | null;
  author?: string | null;
  city?: string | null;
  /** Couverture en data URI (image brute, Chrome décode webp/jpg/png). */
  coverDataUri?: string | null;
}

const MAX_TITLE_LENGTH = 72;

function escapeHtml(value: string): string {
  return value
    .normalize("NFC")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fitTitle(title: string): string {
  const t = title.normalize("NFC").trim().replace(/\s+/g, " ");
  if (t.length <= MAX_TITLE_LENGTH) return t;
  return `${t.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`;
}

function titleFontSize(len: number): number {
  if (len <= 18) return 64;
  if (len <= 34) return 54;
  if (len <= 52) return 46;
  return 40;
}

function formatPrice(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

async function loadFontsCss(): Promise<string> {
  return loadNotoFontsCss();
}

function conditionBadgeHtml(condition?: string | null): string {
  if (condition === "neuf") {
    return `<span class="cond-pill neuf">NEUF</span>`;
  }
  if (condition === "occas") {
    return `<span class="cond-pill occas">OCCASION</span>`;
  }
  return "";
}

function metaRowHtml(author?: string | null, city?: string | null): string {
  const cleanAuthor = author?.normalize("NFC").trim();
  const cleanCity = city?.normalize("NFC").trim();
  if (!cleanAuthor && !cleanCity) return "";

  const authorChip = cleanAuthor
    ? `<div class="meta-chip">
        <svg class="meta-icon" viewBox="0 0 24 24" fill="none" stroke="#c4b5fd" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
          <circle cx="12" cy="7" r="4"/>
        </svg>
        <span class="meta-text" dir="auto">${escapeHtml(cleanAuthor.length > 32 ? `${cleanAuthor.slice(0, 31).trimEnd()}…` : cleanAuthor)}</span>
      </div>`
    : "";

  const cityChip = cleanCity
    ? `<div class="meta-chip">
        <svg class="meta-icon" viewBox="0 0 24 24" fill="none" stroke="#fb923c" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
          <circle cx="12" cy="10" r="3"/>
        </svg>
        <span class="meta-text" dir="auto">${escapeHtml(cleanCity)}</span>
      </div>`
    : "";

  return `<div class="meta-row">${authorChip}${cityChip}</div>`;
}

function priceBlock(data: OgCardData): string {
  if (!(data.price > 0)) return "";
  const hasPromo = Boolean(data.originalPrice && data.originalPrice > data.price);
  const promoHtml = hasPromo
    ? `<span class="old-price">${formatPrice(data.originalPrice!)} Dh</span><span class="promo-badge">PROMO</span>`
    : "";

  return `
    <div class="price-main">
      <span class="price-val">${formatPrice(data.price)}</span>
      <span class="price-cur">Dh</span>
      ${promoHtml}
    </div>
  `;
}

function coverBlock(data: OgCardData): string {
  const condHtml = conditionBadgeHtml(data.condition);
  if (data.coverDataUri) {
    return `
      <div class="cover-stage">
        <div class="cover-halo"></div>
        <div class="cover-frame">
          <img src="${escapeHtml(data.coverDataUri)}" alt="">
        </div>
        ${condHtml}
      </div>
    `;
  }
  return `
    <div class="cover-stage">
      <div class="cover-halo"></div>
      <div class="cover-frame placeholder">
        <svg class="ph-book" viewBox="0 0 24 24" fill="none" stroke="#6D28D9" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
        </svg>
        <div class="ph-text">Couverture<br>non disponible</div>
      </div>
      ${condHtml}
    </div>
  `;
}

export async function buildCardHtml(data: OgCardData): Promise<string> {
  const fonts = await loadFontsCss();
  const title = escapeHtml(fitTitle(data.title));
  const titleLen = fitTitle(data.title).length;
  const priceHtml = priceBlock(data);
  const coverHtml = coverBlock(data);
  const metaHtml = metaRowHtml(data.author, data.city);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
${fonts}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body {
  width: 1200px;
  height: 630px;
  overflow: hidden;
  background: #1a0a40;
}
body {
  font-family: 'NotoSans', 'NotoSansArabic', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}

.card {
  position: relative;
  width: 1200px;
  height: 630px;
  overflow: hidden;
  background: linear-gradient(135deg, #1a0a40 0%, #2e1065 62%, #3b0764 100%);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 46px 56px;
  gap: 44px;
}

.ambient-glow-1 {
  position: absolute;
  top: -190px;
  left: -140px;
  width: 660px;
  height: 660px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(109, 40, 217, 0.34) 0%, rgba(26, 10, 64, 0) 70%);
}
.ambient-glow-2 {
  position: absolute;
  bottom: -220px;
  right: 40px;
  width: 640px;
  height: 640px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(249, 115, 22, 0.18) 0%, rgba(46, 16, 101, 0) 70%);
}

/* Colonne Gauche */
.content-col {
  position: relative;
  z-index: 10;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.top-section {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.header-row {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}

.brand-pill {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  background: #ffffff;
  padding: 10px 22px 10px 12px;
  border-radius: 18px;
  box-shadow: 0 10px 28px rgba(10, 4, 28, 0.35);
}
.logo-box {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  background: #6D28D9;
  border-radius: 11px;
}
.logo-icon {
  width: 24px;
  height: 24px;
}
.brand-title {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.7px;
  line-height: 1;
}
.brand-livre { color: #0F172A; }
.brand-zone { color: #6D28D9; }

.cond-pill {
  position: absolute;
  top: 22px;
  right: 18px;
  z-index: 20;
  display: inline-flex;
  align-items: center;
  padding: 10px 22px;
  border-radius: 999px;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 1.2px;
  color: #ffffff;
  text-transform: uppercase;
  border: 2.5px solid rgba(255, 255, 255, 0.92);
  box-shadow: 0 10px 26px rgba(10, 4, 28, 0.45);
}
.cond-pill.neuf { background: #F97316; }
.cond-pill.occas { background: #0d9488; }

.title-group {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.book-title {
  color: #ffffff;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -1.2px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: break-word;
}

.meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 22px;
}
.meta-chip {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: 100%;
}
.meta-icon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
}
.meta-text {
  font-size: 25px;
  font-weight: 600;
  color: #e9d5ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bottom-section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.price-main {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 14px;
}
.price-val {
  font-size: 92px;
  font-weight: 800;
  color: #fb923c;
  line-height: 0.95;
  letter-spacing: -2.4px;
}
.price-cur {
  font-size: 36px;
  font-weight: 800;
  color: #e2e8f0;
}
.old-price {
  font-size: 40px;
  font-weight: 800;
  color: #cbd5e1;
  text-decoration: line-through;
  text-decoration-thickness: 4px;
  margin-left: 8px;
}
.promo-badge {
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0.8px;
  color: #ffffff;
  background: #F97316;
  padding: 7px 16px;
  border-radius: 8px;
}

/* Colonne Droite : Couverture complète NON coupée, inclinaison max 4 deg */
.cover-stage {
  position: relative;
  z-index: 10;
  width: 380px;
  height: 520px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.cover-halo {
  position: absolute;
  inset: 14px;
  border-radius: 24px;
  background: radial-gradient(circle, rgba(167, 139, 250, 0.28) 0%, rgba(46, 16, 101, 0) 72%);
  filter: blur(18px);
}
.cover-frame {
  position: relative;
  max-width: 100%;
  max-height: 100%;
  border-radius: 12px;
  overflow: hidden;
  background: #ffffff;
  transform: perspective(1600px) rotateY(-4deg) rotateZ(2deg);
  box-shadow:
    0 26px 60px rgba(10, 4, 28, 0.55),
    0 8px 20px rgba(10, 4, 28, 0.32),
    0 0 0 2px rgba(255, 255, 255, 0.24);
}
.cover-frame img {
  display: block;
  width: auto;
  height: auto;
  max-width: 360px;
  max-height: 500px;
  object-fit: contain;
}

.cover-frame.placeholder {
  width: 340px;
  height: 480px;
  background: linear-gradient(150deg, #ede9fe 0%, #ddd6fe 100%);
  border: 2px dashed rgba(109, 40, 217, 0.35);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 36px;
}
.ph-book {
  width: 88px;
  height: 88px;
  margin-bottom: 20px;
}
.ph-text {
  font-size: 25px;
  font-weight: 700;
  color: #5b21b6;
  line-height: 1.35;
}
</style>
</head>
<body>
  <div class="card">
    <div class="ambient-glow-1"></div>
    <div class="ambient-glow-2"></div>

    <div class="content-col">
      <div class="top-section">
        <div class="header-row">
          <div class="brand-pill">
            <div class="logo-box">
              <svg class="logo-icon" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
              </svg>
            </div>
            <div class="brand-title">
              <span class="brand-livre">Livre</span><span class="brand-zone">Zone</span>
            </div>
          </div>
        </div>

        <div class="title-group">
          <div class="book-title" dir="auto" style="font-size: ${titleFontSize(titleLen)}px;">
            ${title}
          </div>
          ${metaHtml}
        </div>
      </div>

      <div class="bottom-section">
        ${priceHtml}
      </div>
    </div>

    ${coverHtml}
  </div>
</body>
</html>`;
}
