// Studio Marketing LivreZone — Templates HTML/CSS 100 % pur TypeScript.
// Utilisable côté navigateur (aperçu live iframe) et côté serveur Chromium (export PNG HD).
// Zéro emoji brut (uniquement SVG inline pour un rendu Chromium identique partout).

export type MockupFormat = "story" | "post";

export type MockupTemplateId =
  | "selection-5"
  | "top-3-podium"
  | "grille-4"
  | "duo-livres"
  | "livre-star"
  | "collection-flash"
  | "story-realiste"
  | "main-librairie"
  | "ebook-gratuit";

export type MainLibrairieScenePlan = "etals" | "rayons-bois" | "moderne-claire";
export type MainLibrairieHandTone = "mate" | "claire" | "foncee";

export const MAIN_LIBRAIRIE_PLANS: ReadonlyArray<{
  id: MainLibrairieScenePlan;
  label: string;
  backdropFile: string;
  mirrored: boolean;
}> = [
  { id: "etals", label: "Plan 1 • Rayons Librairie", backdropFile: "bg-librairie-etals.jpg", mirrored: false },
  { id: "rayons-bois", label: "Plan 2 • Étagères Bois", backdropFile: "bg-librairie-rayons-bois.jpg", mirrored: true },
  { id: "moderne-claire", label: "Plan 3 • Présentoir Moderne", backdropFile: "bg-librairie-moderne-claire.jpg", mirrored: false },
];

export const MAIN_LIBRAIRIE_HANDS: ReadonlyArray<{
  id: MainLibrairieHandTone;
  label: string;
  swatch: string;
  handFile: string;
}> = [
  { id: "mate", label: "Hâlée", swatch: "#C88A65", handFile: "hand-mate.png" },
  { id: "claire", label: "Claire", swatch: "#F2C6AE", handFile: "hand-claire.png" },
  { id: "foncee", label: "Foncée", swatch: "#6F3F26", handFile: "hand-foncee.png" },
];

export function resolveMainLibrairiePlan(plan?: MainLibrairieScenePlan) {
  return MAIN_LIBRAIRIE_PLANS.find((p) => p.id === plan) ?? MAIN_LIBRAIRIE_PLANS[0];
}

export function resolveMainLibrairieHand(tone?: MainLibrairieHandTone) {
  return MAIN_LIBRAIRIE_HANDS.find((h) => h.id === tone) ?? MAIN_LIBRAIRIE_HANDS[0];
}

export type MockupThemeId =
  | "violet-royal"
  | "orange-promo"
  | "clair-editorial"
  | "emeraude-savoir"
  | "bleu-nuit"
  | "sable-kraft"
  | "bordeaux-classique"
  | "noir-or";

export type SocialNetwork = "facebook" | "instagram" | "linkedin" | "whatsapp";

export interface FormatSpec {
  id: MockupFormat;
  label: string;
  subtitle: string;
  ratio: string;
  width: number;
  height: number;
  safeTop: number;
  safeBottom: number;
}

export const MOCKUP_FORMATS: Record<MockupFormat, FormatSpec> = {
  story: {
    id: "story",
    label: "Story Verticale",
    subtitle: "1080×1920 • Zones libres 180px haut / 240px bas",
    ratio: "9:16",
    width: 1080,
    height: 1920,
    safeTop: 180,
    safeBottom: 240,
  },
  post: {
    id: "post",
    label: "Post / Affiche Portrait",
    subtitle: "1080×1350 • Idéal fil Facebook & Instagram",
    ratio: "4:5",
    width: 1080,
    height: 1350,
    safeTop: 48,
    safeBottom: 48,
  },
};

export interface ThemeSpec {
  id: MockupThemeId;
  name: string;
  swatch: string;
  isDark: boolean;
  bgGradient: string;
  glowTop: string;
  glowBottom: string;
  titleColor: string;
  subtitleColor: string;
  cardBg: string;
  cardBorder: string;
  cardTitle: string;
  priceColor: string;
  oldPriceColor: string;
  topBadgeBg: string;
  topBadgeText: string;
  ctaBg: string;
  ctaText: string;
  footerText: string;
}

export const MOCKUP_THEMES: Record<MockupThemeId, ThemeSpec> = {
  "violet-royal": {
    id: "violet-royal",
    name: "Violet Royal",
    swatch: "#6D28D9",
    isDark: true,
    bgGradient: "linear-gradient(155deg, #1a0a40 0%, #2e1065 55%, #4c1d95 100%)",
    glowTop: "rgba(109, 40, 217, 0.42)",
    glowBottom: "rgba(249, 115, 22, 0.22)",
    titleColor: "#ffffff",
    subtitleColor: "#e9d5ff",
    cardBg: "rgba(255, 255, 255, 0.10)",
    cardBorder: "rgba(255, 255, 255, 0.22)",
    cardTitle: "#ffffff",
    priceColor: "#fb923c",
    oldPriceColor: "#e2e8f0",
    topBadgeBg: "#F97316",
    topBadgeText: "#ffffff",
    ctaBg: "linear-gradient(90deg, #F97316 0%, #ea580c 100%)",
    ctaText: "#ffffff",
    footerText: "#e9d5ff",
  },
  "orange-promo": {
    id: "orange-promo",
    name: "Orange Promo",
    swatch: "#F97316",
    isDark: true,
    bgGradient: "linear-gradient(155deg, #7c2d12 0%, #c2410c 46%, #F97316 100%)",
    glowTop: "rgba(253, 224, 71, 0.24)",
    glowBottom: "rgba(26, 10, 64, 0.45)",
    titleColor: "#ffffff",
    subtitleColor: "#ffedd5",
    cardBg: "rgba(26, 10, 64, 0.48)",
    cardBorder: "rgba(255, 255, 255, 0.28)",
    cardTitle: "#ffffff",
    priceColor: "#fde047",
    oldPriceColor: "#fed7aa",
    topBadgeBg: "#1a0a40",
    topBadgeText: "#fde047",
    ctaBg: "linear-gradient(90deg, #1a0a40 0%, #4c1d95 100%)",
    ctaText: "#ffffff",
    footerText: "#ffffff",
  },
  "clair-editorial": {
    id: "clair-editorial",
    name: "Clair Éditorial",
    swatch: "#F5F3FF",
    isDark: false,
    bgGradient: "linear-gradient(160deg, #F5F3FF 0%, #ffffff 55%, #ede9fe 100%)",
    glowTop: "rgba(109, 40, 217, 0.14)",
    glowBottom: "rgba(249, 115, 22, 0.11)",
    titleColor: "#4c1d95",
    subtitleColor: "#475569",
    cardBg: "#ffffff",
    cardBorder: "rgba(109, 40, 217, 0.16)",
    cardTitle: "#0F172A",
    priceColor: "#F97316",
    oldPriceColor: "#64748b",
    topBadgeBg: "#6D28D9",
    topBadgeText: "#ffffff",
    ctaBg: "linear-gradient(90deg, #F97316 0%, #ea580c 100%)",
    ctaText: "#ffffff",
    footerText: "#4c1d95",
  },
  "emeraude-savoir": {
    id: "emeraude-savoir",
    name: "Émeraude Savoir",
    swatch: "#059669",
    isDark: true,
    bgGradient: "linear-gradient(155deg, #064e3b 0%, #047857 52%, #065f46 100%)",
    glowTop: "rgba(52, 211, 153, 0.28)",
    glowBottom: "rgba(251, 191, 36, 0.22)",
    titleColor: "#ffffff",
    subtitleColor: "#d1fae5",
    cardBg: "rgba(255, 255, 255, 0.11)",
    cardBorder: "rgba(255, 255, 255, 0.24)",
    cardTitle: "#ffffff",
    priceColor: "#fde047",
    oldPriceColor: "#a7f3d0",
    topBadgeBg: "#fbbf24",
    topBadgeText: "#064e3b",
    ctaBg: "linear-gradient(90deg, #fbbf24 0%, #f59e0b 100%)",
    ctaText: "#064e3b",
    footerText: "#d1fae5",
  },
  "bleu-nuit": {
    id: "bleu-nuit",
    name: "Bleu Nuit",
    swatch: "#1e3a8a",
    isDark: true,
    bgGradient: "linear-gradient(155deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)",
    glowTop: "rgba(56, 189, 248, 0.24)",
    glowBottom: "rgba(245, 158, 11, 0.20)",
    titleColor: "#ffffff",
    subtitleColor: "#cbd5e1",
    cardBg: "rgba(255, 255, 255, 0.09)",
    cardBorder: "rgba(148, 163, 184, 0.28)",
    cardTitle: "#ffffff",
    priceColor: "#fbbf24",
    oldPriceColor: "#94a3b8",
    topBadgeBg: "#38bdf8",
    topBadgeText: "#0f172a",
    ctaBg: "linear-gradient(90deg, #f59e0b 0%, #d97706 100%)",
    ctaText: "#ffffff",
    footerText: "#e2e8f0",
  },
  "sable-kraft": {
    id: "sable-kraft",
    name: "Papier Librairie",
    swatch: "#f5efe6",
    isDark: false,
    bgGradient: "linear-gradient(160deg, #faf6ef 0%, #f3eadc 55%, #ebe0ce 100%)",
    glowTop: "rgba(180, 83, 9, 0.12)",
    glowBottom: "rgba(109, 40, 217, 0.10)",
    titleColor: "#291d14",
    subtitleColor: "#5c4938",
    cardBg: "#ffffff",
    cardBorder: "rgba(146, 64, 14, 0.18)",
    cardTitle: "#1c1917",
    priceColor: "#c2410c",
    oldPriceColor: "#78716c",
    topBadgeBg: "#6D28D9",
    topBadgeText: "#ffffff",
    ctaBg: "linear-gradient(90deg, #6D28D9 0%, #5b21b6 100%)",
    ctaText: "#ffffff",
    footerText: "#5c4938",
  },
  "bordeaux-classique": {
    id: "bordeaux-classique",
    name: "Bordeaux Classique",
    swatch: "#881337",
    isDark: true,
    bgGradient: "linear-gradient(155deg, #4c0519 0%, #881337 54%, #9f1239 100%)",
    glowTop: "rgba(251, 191, 36, 0.22)",
    glowBottom: "rgba(244, 63, 94, 0.24)",
    titleColor: "#ffffff",
    subtitleColor: "#ffe4e6",
    cardBg: "rgba(255, 255, 255, 0.10)",
    cardBorder: "rgba(255, 228, 230, 0.24)",
    cardTitle: "#ffffff",
    priceColor: "#fde68a",
    oldPriceColor: "#fecdd3",
    topBadgeBg: "#fde68a",
    topBadgeText: "#4c0519",
    ctaBg: "linear-gradient(90deg, #fde68a 0%, #f59e0b 100%)",
    ctaText: "#4c0519",
    footerText: "#ffe4e6",
  },
  "noir-or": {
    id: "noir-or",
    name: "Noir & Or",
    swatch: "#18181b",
    isDark: true,
    bgGradient: "linear-gradient(155deg, #09090b 0%, #18181b 52%, #27272a 100%)",
    glowTop: "rgba(234, 179, 8, 0.24)",
    glowBottom: "rgba(109, 40, 217, 0.22)",
    titleColor: "#fafafa",
    subtitleColor: "#d4d4d8",
    cardBg: "rgba(255, 255, 255, 0.08)",
    cardBorder: "rgba(234, 179, 8, 0.34)",
    cardTitle: "#ffffff",
    priceColor: "#facc15",
    oldPriceColor: "#a1a1aa",
    topBadgeBg: "#facc15",
    topBadgeText: "#09090b",
    ctaBg: "linear-gradient(90deg, #facc15 0%, #eab308 100%)",
    ctaText: "#09090b",
    footerText: "#e4e4e7",
  },
};

export interface MockupTemplateMeta {
  id: MockupTemplateId;
  name: string;
  description: string;
  minBooks: number;
  maxBooks: number;
  defaultTopBadge: string;
  defaultHeadline: string;
  defaultSubtitle: string;
}

export const SOCIAL_MOCKUP_TEMPLATES: MockupTemplateMeta[] = [
  {
    id: "selection-5",
    name: "Sélection 5 Livres",
    description: "Podium N°1 mis en vedette + 4 cartes numérotées (Top Romans, Nos Mangas, Pack Rentrée…).",
    minBooks: 2,
    maxBooks: 5,
    defaultTopBadge: "LES ROMANS DU JOUR",
    defaultHeadline: "5 Pépites à Ne Pas Rater",
    defaultSubtitle: "Disponibles dès maintenant sur LivreZone",
  },
  {
    id: "top-3-podium",
    name: "Top 3 Podium",
    description: "1 livre vedette en haut + 2 grandes cartes numérotées en bas — lisibilité maximale sur mobile.",
    minBooks: 2,
    maxBooks: 3,
    defaultTopBadge: "TOP 3 DE LA SEMAINE",
    defaultHeadline: "3 Lectures Incontournables",
    defaultSubtitle: "Liens directs de chaque titre en 1er commentaire",
  },
  {
    id: "grille-4",
    name: "Grille 4 Coups de Cœur",
    description: "4 grandes couvertures équilibrées en 2×2 avec numéros #1 à #4 et prix bien visibles.",
    minBooks: 2,
    maxBooks: 4,
    defaultTopBadge: "COUPS DE CŒUR",
    defaultHeadline: "4 Livres à Découvrir Aujourd’hui",
    defaultSubtitle: "Retrouvez chaque lien en commentaire",
  },
  {
    id: "duo-livres",
    name: "Duo Face-à-Face",
    description: "2 livres côte à côte en grand format (pack, deux tomes ou duel de lectures).",
    minBooks: 2,
    maxBooks: 2,
    defaultTopBadge: "DUO DU JOUR",
    defaultHeadline: "2 Pépites à Lire Cette Semaine",
    defaultSubtitle: "Liens directs disponibles en commentaire",
  },
  {
    id: "livre-star",
    name: "Livre Star du Jour",
    description: "1 livre mis en vedette avec très grande couverture, logo LivreZone et infos compactes en bas.",
    minBooks: 1,
    maxBooks: 1,
    defaultTopBadge: "LIVRE STAR DU JOUR",
    defaultHeadline: "Coup de Cœur LivreZone",
    defaultSubtitle: "Disponible partout au Maroc",
  },
  {
    id: "collection-flash",
    name: "Collection / Promos Flash",
    description: "Bannière personnalisable + 2 à 6 livres avec badges NEUF / OCCASION ou PDF GRATUIT.",
    minBooks: 2,
    maxBooks: 6,
    defaultTopBadge: "PROMOS FLASH",
    defaultHeadline: "Les Romans à moins de 50 Dh",
    defaultSubtitle: "Sélection vérifiée • Quantités limitées",
  },
  {
    id: "story-realiste",
    name: "Fond Réaliste (Librairie)",
    description: "1 livre en gros plan posé sur un comptoir de librairie réel avec pastille prix et bandeau LivreZone.",
    minBooks: 1,
    maxBooks: 1,
    defaultTopBadge: "DISPONIBLE SUR LIVREZONE",
    defaultHeadline: "Coup de Cœur en Librairie",
    defaultSubtitle: "Commandez en ligne • Livraison au Maroc",
  },
  {
    id: "main-librairie",
    name: "Main en Librairie (Zoom)",
    description: "1 livre en très gros plan tenu en main dans une librairie (3 plans, 3 teintes de main) avec prix et logo.",
    minBooks: 1,
    maxBooks: 1,
    defaultTopBadge: "DISPONIBLE SUR LIVREZONE",
    defaultHeadline: "Coup de Cœur en Librairie",
    defaultSubtitle: "Commandez sur LivreZone • Partout au Maroc",
  },
  {
    id: "ebook-gratuit",
    name: "Ebook PDF Gratuit",
    description: "Affiche dédiée aux ebooks libres de droit : couverture, badge PDF GRATUIT, pages, taille et lien de téléchargement.",
    minBooks: 1,
    maxBooks: 1,
    defaultTopBadge: "EBOOK PDF GRATUIT",
    defaultHeadline: "Téléchargez Ce Classique Gratuitement",
    defaultSubtitle: "Œuvre libre de droit • Format PDF • Lien en commentaire",
  },
];

export interface SocialBookItem {
  id?: number;
  title: string;
  isbn?: string | null;
  price: number;
  originalPrice?: number | null;
  condition?: string | null;
  author?: string | null;
  city?: string | null;
  categoryCode?: string | null;
  categoryName?: string | null;
  summary?: string | null;
  /** URL absolue (aperçu navigateur) ou data URI (rendu Chromium). */
  coverDataUri?: string | null;
  url?: string | null;
  isFreeEbook?: boolean;
  pageCount?: number | null;
  fileSizeLabel?: string | null;
  license?: string | null;
  downloadUrl?: string | null;
}

export interface SocialMockupInput {
  template: MockupTemplateId;
  format: MockupFormat;
  theme?: MockupThemeId;
  topBadge?: string;
  headline?: string;
  subtitle?: string;
  categoryCode?: string | null;
  categoryName?: string | null;
  ctaLabel?: string;
  targetUrl?: string;
  books: SocialBookItem[];
  /** CSS @font-face embarqué pour rendu Chromium offline. */
  fontsCss?: string;
  /** Image de fond réaliste (URL /marketing/... côté navigateur ou data URI côté Chromium). */
  backdropDataUri?: string;
  /** Image main transparente pour le template main-librairie. */
  handDataUri?: string;
  /** Plan caméra de la librairie pour le template main-librairie (défaut : Plan 1 étals). */
  scenePlan?: MainLibrairieScenePlan;
  /** Teinte de peau de la main pour le template main-librairie (défaut : hâlée). */
  handTone?: MainLibrairieHandTone;
  /** Afficher le logo, prix et infos sur le visuel (défaut : true). */
  showOverlay?: boolean;
  /** Affiche les repères de sécurité Story (aperçu éditeur uniquement, jamais en export PNG). */
  showSafeGuides?: boolean;
}

function escapeHtml(value: string): string {
  return value
    .normalize("NFC")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncate(value: string, maxLen: number): string {
  const clean = value.normalize("NFC").trim().replace(/\s+/g, " ");
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function formatPrice(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function conditionMeta(condition?: string | null, isFreeEbook?: boolean): { text: string; bg: string } | null {
  if (isFreeEbook) return { text: "PDF GRATUIT", bg: "#059669" };
  if (!condition) return null;
  const c = condition.toLowerCase();
  if (c === "neuf" || c === "new") return { text: "NEUF", bg: "#F97316" };
  if (c === "occas" || c === "occasion" || c === "used" || c === "bon_etat" || c === "tres_bon_etat") {
    return { text: "OCCASION", bg: "#0d9488" };
  }
  return null;
}

function priceText(book: SocialBookItem): string {
  if (book.isFreeEbook) return "GRATUIT";
  const p = formatPrice(book.price);
  return p ? `${p} Dh` : "";
}

function livreZonePillHtml(compact = false): string {
  const box = compact ? 38 : 44;
  const icon = compact ? 22 : 26;
  const fontSize = compact ? 25 : 29;
  return `
    <div style="display:inline-flex;align-items:center;gap:12px;background:#ffffff;padding:${compact ? "8px 18px 8px 10px" : "10px 22px 10px 12px"};border-radius:16px;box-shadow:0 8px 24px rgba(10,4,28,0.22);border:1px solid rgba(109,40,217,0.12);flex-shrink:0;">
      <div style="width:${box}px;height:${box}px;border-radius:11px;background:#6D28D9;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:${icon}px;height:${icon}px;">
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
        </svg>
      </div>
      <div style="font-size:${fontSize}px;font-weight:900;letter-spacing:-0.7px;line-height:1;">
        <span style="color:#0F172A;">Livre</span><span style="color:#6D28D9;">Zone</span>
      </div>
    </div>
  `;
}

function placeholderCoverHtml(title = "LivreZone"): string {
  return `
    <div class="cover-ph">
      <svg viewBox="0 0 24 24" fill="none" stroke="#6D28D9" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:52px;height:52px;margin-bottom:10px;">
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
      </svg>
      <span>${escapeHtml(truncate(title, 34))}</span>
    </div>
  `;
}

function pinSvg(color: string, size = 22): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="width:${size}px;height:${size}px;flex-shrink:0;"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
}

function userSvg(color: string, size = 22): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:${size}px;height:${size}px;flex-shrink:0;"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
}

function safeGuidesOverlay(spec: FormatSpec, enabled?: boolean): string {
  if (!enabled || spec.id !== "story") return "";
  return `
    <div style="position:absolute;top:0;left:0;right:0;height:${spec.safeTop}px;background:rgba(239,68,68,0.18);border-bottom:2px dashed rgba(248,113,113,0.9);z-index:50;display:flex;align-items:flex-end;justify-content:center;padding-bottom:10px;pointer-events:none;">
      <span style="background:rgba(15,23,42,0.8);color:#fecaca;font-size:18px;font-weight:700;padding:4px 14px;border-radius:999px;">Zone libre Story haut (${spec.safeTop}px)</span>
    </div>
    <div style="position:absolute;bottom:0;left:0;right:0;height:${spec.safeBottom}px;background:rgba(239,68,68,0.18);border-top:2px dashed rgba(248,113,113,0.9);z-index:50;display:flex;align-items:flex-start;justify-content:center;padding-top:10px;pointer-events:none;">
      <span style="background:rgba(15,23,42,0.8);color:#fecaca;font-size:18px;font-weight:700;padding:4px 14px;border-radius:999px;">Zone libre Stickers / Lien (${spec.safeBottom}px)</span>
    </div>
  `;
}

function localPreviewFontsCss(): string {
  const weights: Array<[string, string, number]> = [
    ["NotoSans-Regular.ttf", "NotoSansArabic-Regular.ttf", 400],
    ["NotoSans-SemiBold.ttf", "NotoSansArabic-SemiBold.ttf", 600],
    ["NotoSans-Bold.ttf", "NotoSansArabic-Bold.ttf", 700],
    ["NotoSans-ExtraBold.ttf", "NotoSansArabic-ExtraBold.ttf", 800],
    ["NotoSans-ExtraBold.ttf", "NotoSansArabic-ExtraBold.ttf", 900],
  ];

  return weights
    .flatMap(([latin, arabic, weight]) => [
      `@font-face { font-family: 'NotoSans'; src: url('/fonts/${latin}') format('truetype'); font-weight: ${weight}; font-style: normal; font-display: swap; }`,
      `@font-face { font-family: 'NotoSansArabic'; src: url('/fonts/${arabic}') format('truetype'); font-weight: ${weight}; font-style: normal; font-display: swap; }`,
    ])
    .join("\n");
}

function baseDocumentCss(spec: FormatSpec, theme: ThemeSpec, fontsCss?: string): string {
  const fontBlock = fontsCss ? fontsCss : localPreviewFontsCss();

  return `
    ${fontBlock}
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: ${spec.width}px;
      height: ${spec.height}px;
      overflow: hidden;
      background: ${theme.isDark ? "#1a0a40" : "#F5F3FF"};
    }
    body {
      font-family: 'NotoSans', 'NotoSansArabic', 'Noto Sans', 'Noto Sans Arabic', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    .canvas {
      position: relative;
      width: ${spec.width}px;
      height: ${spec.height}px;
      overflow: hidden;
      background: ${theme.bgGradient};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: ${spec.safeTop}px 52px ${spec.safeBottom}px;
    }
    .glow-top {
      position: absolute; top: -180px; left: -140px; width: 680px; height: 680px; border-radius: 50%;
      background: radial-gradient(circle, ${theme.glowTop} 0%, rgba(0,0,0,0) 70%);
      pointer-events: none;
    }
    .glow-bottom {
      position: absolute; bottom: -180px; right: -120px; width: 680px; height: 680px; border-radius: 50%;
      background: radial-gradient(circle, ${theme.glowBottom} 0%, rgba(0,0,0,0) 70%);
      pointer-events: none;
    }
    .cover-ph {
      width: 100%; height: 100%;
      background: linear-gradient(150deg, #ede9fe 0%, #ddd6fe 100%);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      color: #5b21b6; font-weight: 800; font-size: 18px; text-align: center; padding: 14px;
    }
    .cond-pill {
      position: absolute; top: 10px; right: 10px; z-index: 15;
      padding: 6px 14px; border-radius: 999px;
      font-size: 16px; font-weight: 800; letter-spacing: 0.9px; color: #ffffff;
      border: 2px solid rgba(255,255,255,0.92);
      box-shadow: 0 6px 14px rgba(10,4,28,0.35);
    }
  `;
}

function buildSelection5Html(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const books = input.books.slice(0, 5);
  const hero = books[0] ?? { title: "Sélection LivreZone", price: 0 };
  const others = books.slice(1, 5);
  const isStory = spec.id === "story";

  const topBadge = escapeHtml((input.topBadge || "LES ROMANS DU JOUR").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || "5 Pépites à Ne Pas Rater", 58));
  const subtitle = escapeHtml(truncate(input.subtitle || "Disponibles dès maintenant sur LivreZone", 72));

  const heroPrice = priceText(hero);
  const heroPromo = Boolean(!hero.isFreeEbook && hero.originalPrice && hero.originalPrice > hero.price && hero.price > 0);
  const heroCond = conditionMeta(hero.condition, hero.isFreeEbook);

  const othersHtml = others
    .map((b, idx) => {
      const rank = idx + 2;
      const p = priceText(b);
      const cond = conditionMeta(b.condition, b.isFreeEbook);
      return `
        <div class="sub-card">
          <div class="sub-cover-wrap">
            ${b.coverDataUri ? `<img src="${escapeHtml(b.coverDataUri)}" alt="">` : placeholderCoverHtml(b.title)}
            <div class="rank-pill">#${rank}</div>
            ${cond ? `<div class="mini-cond" style="background:${cond.bg};">${cond.text}</div>` : ""}
          </div>
          <div class="sub-info">
            <div class="sub-title" dir="auto">${escapeHtml(truncate(b.title, 34))}</div>
            ${p ? `<div class="sub-price">${p}</div>` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .header {
    position: relative; z-index: 5;
    display: flex; flex-direction: column; gap: ${isStory ? 16 : 12}px;
  }
  .header-top {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
  }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 22px; border-radius: 999px;
    box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .headline {
    font-size: ${isStory ? 54 : 46}px; font-weight: 900; color: ${theme.titleColor};
    line-height: 1.06; letter-spacing: -1.2px;
  }
  .subtitle {
    font-size: ${isStory ? 24 : 21}px; font-weight: 600; color: ${theme.subtitleColor};
  }
  .stage {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: flex; flex-direction: column; gap: ${isStory ? 22 : 16}px;
    padding: ${isStory ? "26px 0" : "18px 0"};
  }
  .hero-card {
    background: ${theme.cardBg};
    border: 1.5px solid ${theme.cardBorder};
    border-radius: 26px;
    padding: ${isStory ? 24 : 18}px;
    display: flex; align-items: center; gap: 26px;
    flex: ${isStory ? "0 0 400px" : "0 0 320px"};
    min-height: 0;
    box-shadow: 0 18px 40px rgba(10, 4, 28, 0.16);
  }
  .hero-cover-wrap {
    position: relative; height: 100%; aspect-ratio: 2 / 3;
    border-radius: 14px; overflow: hidden; flex-shrink: 0;
    background: #ffffff;
    box-shadow: 0 14px 30px rgba(10, 4, 28, 0.35);
  }
  .hero-cover-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .hero-rank {
    position: absolute; top: 10px; left: 10px;
    background: #F97316; color: #ffffff;
    font-size: 22px; font-weight: 900; padding: 5px 14px; border-radius: 999px;
    box-shadow: 0 6px 14px rgba(0,0,0,0.28);
  }
  .hero-meta {
    flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px;
  }
  .hero-kicker {
    font-size: 18px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase;
    color: ${theme.priceColor};
  }
  .hero-title {
    font-size: ${isStory ? 34 : 30}px; font-weight: 900; color: ${theme.cardTitle};
    line-height: 1.15;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden;
  }
  .hero-author {
    display: flex; align-items: center; gap: 8px;
    font-size: 20px; font-weight: 600; color: ${theme.subtitleColor};
  }
  .hero-price-row {
    display: flex; align-items: baseline; flex-wrap: wrap; gap: 12px; margin-top: 4px;
  }
  .hero-price {
    font-size: ${isStory ? 54 : 46}px; font-weight: 900; color: ${theme.priceColor}; line-height: 1;
  }
  .hero-old {
    font-size: 32px; font-weight: 800; color: ${theme.oldPriceColor};
    text-decoration: line-through; text-decoration-thickness: 4px;
  }
  .sub-grid {
    flex: 1; min-height: 0;
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: ${isStory ? 20 : 14}px;
  }
  .sub-card {
    background: ${theme.cardBg};
    border: 1.5px solid ${theme.cardBorder};
    border-radius: 20px;
    padding: 14px;
    display: flex; align-items: center; gap: 16px;
    min-height: 0; overflow: hidden;
  }
  .sub-cover-wrap {
    position: relative; height: 100%; aspect-ratio: 2 / 3;
    border-radius: 10px; overflow: hidden; flex-shrink: 0; background: #ffffff;
    box-shadow: 0 8px 18px rgba(10, 4, 28, 0.25);
  }
  .sub-cover-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .rank-pill {
    position: absolute; top: 6px; left: 6px;
    background: #1a0a40; color: #ffffff;
    font-size: 16px; font-weight: 900; padding: 3px 10px; border-radius: 999px;
  }
  .mini-cond {
    position: absolute; bottom: 6px; left: 6px;
    color: #ffffff; font-size: 12px; font-weight: 800; padding: 3px 8px; border-radius: 6px;
  }
  .sub-info {
    flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px;
  }
  .sub-title {
    font-size: ${isStory ? 22 : 20}px; font-weight: 800; color: ${theme.cardTitle};
    line-height: 1.2;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden;
  }
  .sub-price {
    font-size: ${isStory ? 28 : 25}px; font-weight: 900; color: ${theme.priceColor};
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="header">
      <div class="header-top">
        ${livreZonePillHtml()}
        <div class="top-badge">${topBadge}</div>
      </div>
      <div class="headline" dir="auto">${headline}</div>
      <div class="subtitle" dir="auto">${subtitle}</div>
    </div>

    <div class="stage">
      <div class="hero-card">
        <div class="hero-cover-wrap">
          ${hero.coverDataUri ? `<img src="${escapeHtml(hero.coverDataUri)}" alt="">` : placeholderCoverHtml(hero.title)}
          <div class="hero-rank">#1</div>
          ${heroCond ? `<div class="cond-pill" style="background:${heroCond.bg};">${heroCond.text}</div>` : ""}
        </div>
        <div class="hero-meta">
          <div class="hero-kicker">Couverture N°1 de la sélection</div>
          <div class="hero-title" dir="auto">${escapeHtml(truncate(hero.title, 58))}</div>
          ${
            hero.author || hero.city
              ? `<div class="hero-author" dir="auto">
                  ${hero.author ? `${userSvg(theme.subtitleColor, 20)}<span>${escapeHtml(truncate(hero.author, 28))}</span>` : ""}
                  ${hero.city ? `${pinSvg(theme.priceColor, 20)}<span>${escapeHtml(hero.city)}</span>` : ""}
                </div>`
              : ""
          }
          ${
            heroPrice
              ? `<div class="hero-price-row">
                  <span class="hero-price">${heroPrice}</span>
                  ${heroPromo ? `<span class="hero-old">${formatPrice(hero.originalPrice!)} Dh</span>` : ""}
                </div>`
              : ""
          }
        </div>
      </div>

      <div class="sub-grid">
        ${othersHtml}
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildLivreStarHtml(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const book = input.books[0] ?? { title: "Livre Star LivreZone", price: 0 };
  const isStory = spec.id === "story";

  const topBadge = escapeHtml((input.topBadge || "LIVRE STAR DU JOUR").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || book.title || "Livre Star du Jour", 66));
  const subtitle = escapeHtml(
    truncate(
      input.subtitle || book.summary || "",
      110,
    ),
  );

  const priceStr = formatPrice(book.price);
  const hasPromo = Boolean(book.originalPrice && book.originalPrice > book.price && book.price > 0);
  const discountPct = hasPromo
    ? Math.round(((book.originalPrice! - book.price) / book.originalPrice!) * 100)
    : 0;
  const cond = conditionMeta(book.condition);

  const coverW = isStory ? 660 : 560;
  const coverH = isStory ? 960 : 750;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .header {
    position: relative; z-index: 5;
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
  }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 22px; border-radius: 999px;
    box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .center-stage {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: ${isStory ? "22px 0" : "14px 0"};
  }
  .cover-wrap {
    position: relative;
    max-width: ${coverW}px; max-height: ${coverH}px;
    display: flex; align-items: center; justify-content: center;
  }
  .cover-box {
    max-width: 100%; max-height: 100%; border-radius: 18px; overflow: hidden;
    background: #ffffff;
    transform: rotate(-1.5deg);
    box-shadow: 0 32px 72px rgba(10, 4, 28, 0.38), 0 10px 24px rgba(10, 4, 28, 0.2);
    border: 3px solid ${theme.isDark ? "rgba(255,255,255,0.28)" : "rgba(109,40,217,0.16)"};
  }
  .cover-box img {
    width: auto; height: auto;
    max-width: ${coverW}px; max-height: ${coverH}px;
    min-height: ${isStory ? 620 : 500}px;
    object-fit: contain; display: block;
  }
  .compact-info {
    position: relative; z-index: 5;
    display: flex; flex-direction: column; align-items: center; text-align: center;
    gap: ${isStory ? 12 : 8}px;
  }
  .star-title {
    font-size: ${isStory ? 38 : 32}px; font-weight: 900; color: ${theme.titleColor};
    line-height: 1.12; letter-spacing: -0.7px; max-width: 900px;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .meta-line {
    display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 18px;
    font-size: 21px; font-weight: 600; color: ${theme.subtitleColor};
  }
  .meta-item { display: inline-flex; align-items: center; gap: 7px; }
  .star-sub {
    font-size: 19px; font-weight: 500; color: ${theme.subtitleColor}; opacity: 0.9;
    max-width: 820px; line-height: 1.3;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden;
  }
  .price-row {
    display: inline-flex; align-items: baseline; justify-content: center; flex-wrap: wrap; gap: 14px;
    margin-top: 2px;
  }
  .price-val { font-size: ${isStory ? 54 : 46}px; font-weight: 900; color: ${theme.priceColor}; line-height: 1; }
  .price-cur { font-size: 24px; font-weight: 800; color: ${theme.titleColor}; }
  .old-price {
    font-size: 34px; font-weight: 800; color: ${theme.oldPriceColor};
    text-decoration: line-through; text-decoration-thickness: 4px;
  }
  .pct-pill {
    background: #ef4444; color: #ffffff; font-size: 19px; font-weight: 900;
    padding: 4px 12px; border-radius: 8px;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="header">
      ${livreZonePillHtml()}
      <div class="top-badge">${topBadge}</div>
    </div>

    <div class="center-stage">
      <div class="cover-wrap">
        <div class="cover-box">
          ${book.coverDataUri ? `<img src="${escapeHtml(book.coverDataUri)}" alt="">` : placeholderCoverHtml(book.title)}
        </div>
        ${cond ? `<div class="cond-pill" style="background:${cond.bg};top:18px;right:18px;font-size:21px;padding:9px 22px;">${cond.text}</div>` : ""}
      </div>
    </div>

    <div class="compact-info">
      <div class="star-title" dir="auto">${headline}</div>
      ${
        book.author || book.city
          ? `<div class="meta-line" dir="auto">
              ${book.author ? `<span class="meta-item">${userSvg(theme.subtitleColor, 21)}<span>${escapeHtml(truncate(book.author, 32))}</span></span>` : ""}
              ${book.city ? `<span class="meta-item">${pinSvg(theme.priceColor, 21)}<span>${escapeHtml(book.city)}</span></span>` : ""}
            </div>`
          : ""
      }
      ${subtitle ? `<div class="star-sub" dir="auto">${subtitle}</div>` : ""}
      ${
        priceStr
          ? `<div class="price-row">
              <span class="price-val">${priceStr}</span>
              <span class="price-cur">Dh</span>
              ${hasPromo ? `<span class="old-price">${formatPrice(book.originalPrice!)} Dh</span>` : ""}
              ${discountPct > 0 ? `<span class="pct-pill">-${discountPct}%</span>` : ""}
            </div>`
          : ""
      }
    </div>
  </div>
</body>
</html>`;
}

function buildCollectionFlashHtml(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const books = input.books.slice(0, 6);
  const count = books.length || 1;
  const cols = count <= 4 ? 2 : spec.id === "story" ? 2 : 3;
  const rows = Math.ceil(count / cols);
  const isStory = spec.id === "story";

  const topBadge = escapeHtml((input.topBadge || "PROMOS FLASH").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || "Les Romans à moins de 50 Dh", 58));
  const subtitle = escapeHtml(truncate(input.subtitle || `Sélection LivreZone • ${count} offres disponibles`, 72));

  const cardsHtml = books
    .map((b) => {
      const p = priceText(b);
      const hasPromo = Boolean(!b.isFreeEbook && b.originalPrice && b.originalPrice > b.price && b.price > 0);
      const cond = conditionMeta(b.condition, b.isFreeEbook);
      return `
        <div class="flash-card">
          <div class="flash-cover">
            ${b.coverDataUri ? `<img src="${escapeHtml(b.coverDataUri)}" alt="">` : placeholderCoverHtml(b.title)}
            ${cond ? `<div class="cond-pill" style="background:${cond.bg};font-size:13px;padding:4px 10px;top:8px;right:8px;">${cond.text}</div>` : ""}
          </div>
          <div class="flash-info">
            <div class="flash-title" dir="auto">${escapeHtml(truncate(b.title, 34))}</div>
            ${
              p
                ? `<div class="flash-prices">
                    <span class="flash-price">${p}</span>
                    ${hasPromo ? `<span class="flash-old">${formatPrice(b.originalPrice!)} Dh</span>` : ""}
                  </div>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .banner {
    position: relative; z-index: 5;
    display: flex; flex-direction: column; gap: 10px;
  }
  .banner-top {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
  }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 22px; border-radius: 999px;
    box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .headline {
    font-size: ${isStory ? 52 : 44}px; font-weight: 900; color: ${theme.titleColor};
    line-height: 1.07; letter-spacing: -1px;
  }
  .subtitle {
    font-size: ${isStory ? 23 : 20}px; font-weight: 600; color: ${theme.subtitleColor};
  }
  .flash-grid {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: grid;
    grid-template-columns: repeat(${cols}, minmax(0, 1fr));
    grid-template-rows: repeat(${rows}, minmax(0, 1fr));
    gap: ${isStory ? 22 : 18}px;
    padding: ${isStory ? "24px 0" : "18px 0"};
  }
  .flash-card {
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    border-radius: 20px; padding: 12px;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    gap: 10px; min-height: 0; overflow: hidden;
    box-shadow: 0 12px 26px rgba(10, 4, 28, 0.14);
  }
  .flash-cover {
    position: relative; flex: 1; min-height: 0; width: 100%;
    display: flex; align-items: center; justify-content: center;
    border-radius: 12px; overflow: hidden;
    background: ${theme.isDark ? "rgba(0,0,0,0.2)" : "#f8fafc"};
  }
  .flash-cover img {
    width: 100%; height: 100%; object-fit: contain; display: block;
  }
  .flash-info {
    width: 100%; display: flex; flex-direction: column; align-items: center; gap: 4px; flex-shrink: 0;
  }
  .flash-title {
    font-size: ${cols === 3 ? 17 : 20}px; font-weight: 800; color: ${theme.cardTitle};
    text-align: center; line-height: 1.2;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .flash-prices {
    display: flex; align-items: baseline; justify-content: center; gap: 8px; flex-wrap: wrap;
  }
  .flash-price {
    font-size: ${cols === 3 ? 22 : 25}px; font-weight: 900; color: ${theme.priceColor};
  }
  .flash-old {
    font-size: 21px; font-weight: 800; color: ${theme.oldPriceColor};
    text-decoration: line-through; text-decoration-thickness: 3px;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="banner">
      <div class="banner-top">
        ${livreZonePillHtml()}
        <div class="top-badge">${topBadge}</div>
      </div>
      <div class="headline" dir="auto">${headline}</div>
      <div class="subtitle" dir="auto">${subtitle}</div>
    </div>

    <div class="flash-grid">
      ${cardsHtml}
    </div>
  </div>
</body>
</html>`;
}

function buildStoryRealisteHtml(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const book = input.books[0] ?? { title: "Livre LivreZone", price: 0 };
  const isStory = spec.id === "story";

  const topBadge = escapeHtml((input.topBadge || "DISPONIBLE SUR LIVREZONE").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || book.title || "Sélection LivreZone", 60));
  const subtitle = escapeHtml(
    truncate(
      input.subtitle ||
        [book.author, book.city].filter(Boolean).join(" • ") ||
        "Commandez en ligne • Livraison au Maroc",
      76,
    ),
  );

  const priceStr = formatPrice(book.price);
  const hasPromo = Boolean(book.originalPrice && book.originalPrice > book.price && book.price > 0);
  const cond = conditionMeta(book.condition);
  const bgUrl = escapeHtml(input.backdropDataUri || "/marketing/bg-librairie-comptoir.jpg");

  // Gros plan livre proportionnel au cadre (proche du ratio couverture/cadre ~70 %)
  const bookW = isStory ? 760 : 660;
  const bookH = isStory ? 1120 : 880;
  const minBookH = isStory ? 920 : 740;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .canvas {
    background: #1a0a40;
    padding: 0;
  }
  .photo-bg {
    position: absolute;
    inset: 0;
    background-image: url('${bgUrl}');
    background-size: cover;
    background-position: ${isStory ? "center center" : "center 65%"};
  }
  .photo-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(26, 10, 64, 0.38) 0%,
      rgba(26, 10, 64, 0.04) 28%,
      rgba(26, 10, 64, 0.08) 62%,
      rgba(26, 10, 64, 0.58) 100%
    );
  }
  .safe-shell {
    position: relative;
    z-index: 5;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: ${spec.safeTop}px 48px ${spec.safeBottom}px;
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .top-badge {
    background: ${theme.topBadgeBg};
    color: ${theme.topBadgeText};
    font-size: 19px;
    font-weight: 900;
    letter-spacing: 1px;
    padding: 10px 22px;
    border-radius: 999px;
    box-shadow: 0 10px 24px rgba(10, 4, 28, 0.35);
  }
  .counter-stage {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: ${isStory ? "12px 0 18px" : "8px 0 14px"};
  }
  .book-assembly {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .desk-shadow {
    position: absolute;
    bottom: -18px;
    left: 50%;
    transform: translateX(-50%);
    width: 96%;
    height: 46px;
    border-radius: 50%;
    background: radial-gradient(ellipse at center, rgba(15, 23, 42, 0.62) 0%, rgba(15, 23, 42, 0.22) 48%, rgba(15, 23, 42, 0) 76%);
    filter: blur(4px);
  }
  .book-3d {
    position: relative;
    transform: perspective(1500px) rotateY(-10deg);
    transform-style: preserve-3d;
  }
  .book-pages {
    position: absolute;
    top: 10px;
    bottom: 10px;
    right: -20px;
    width: 22px;
    background: repeating-linear-gradient(90deg, #f8fafc 0px, #f8fafc 2px, #cbd5e1 3px, #e2e8f0 4px);
    transform: skewY(-6deg);
    border-radius: 0 6px 6px 0;
    box-shadow: 6px 8px 18px rgba(15, 23, 42, 0.32);
  }
  .book-front {
    position: relative;
    border-radius: 8px 12px 12px 8px;
    overflow: hidden;
    background: #ffffff;
    box-shadow: -12px 24px 54px rgba(15, 23, 42, 0.45), 0 0 0 2px rgba(255, 255, 255, 0.55);
  }
  .book-front img {
    width: auto;
    height: auto;
    max-width: ${bookW}px;
    max-height: ${bookH}px;
    min-height: ${minBookH}px;
    object-fit: contain;
    display: block;
  }
  .price-circle {
    position: absolute;
    left: -34px;
    bottom: 24px;
    z-index: 25;
    width: ${isStory ? 210 : 186}px;
    height: ${isStory ? 210 : 186}px;
    border-radius: 50%;
    background: ${theme.id === "violet-royal" ? "linear-gradient(145deg, #F97316 0%, #ea580c 100%)" : theme.id === "orange-promo" ? "linear-gradient(145deg, #1a0a40 0%, #6D28D9 100%)" : "linear-gradient(145deg, #6D28D9 0%, #4c1d95 100%)"};
    color: #ffffff;
    border: 5px solid #ffffff;
    box-shadow: 0 18px 38px rgba(15, 23, 42, 0.42);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    transform: rotate(-6deg);
    padding: 12px;
  }
  .price-kicker {
    font-size: 16px;
    font-weight: 700;
    opacity: 0.92;
    letter-spacing: 0.4px;
  }
  .price-big {
    font-size: ${isStory ? 54 : 46}px;
    font-weight: 900;
    line-height: 1;
    margin-top: 2px;
  }
  .price-cur {
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 1px;
  }
  .price-old {
    font-size: 22px;
    font-weight: 800;
    text-decoration: line-through;
    text-decoration-thickness: 3px;
    opacity: 0.96;
    margin-top: 3px;
  }
  .caption-pill {
    position: relative;
    align-self: center;
    max-width: 92%;
    background: rgba(255, 255, 255, 0.94);
    border-radius: 22px;
    padding: 16px 32px;
    box-shadow: 0 16px 38px rgba(10, 4, 28, 0.35);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }
  .caption-title {
    font-size: ${isStory ? 30 : 26}px;
    font-weight: 900;
    color: #1a0a40;
    line-height: 1.15;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .caption-sub {
    font-size: 19px;
    font-weight: 600;
    color: #475569;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="photo-bg"></div>
    <div class="photo-scrim"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="safe-shell">
      <div class="header">
        ${livreZonePillHtml()}
        <div class="top-badge">${topBadge}</div>
      </div>

      <div class="counter-stage">
        <div class="book-assembly">
          <div class="desk-shadow"></div>
          <div class="book-3d">
            <div class="book-pages"></div>
            <div class="book-front">
              ${book.coverDataUri ? `<img src="${escapeHtml(book.coverDataUri)}" alt="">` : placeholderCoverHtml(book.title)}
            </div>
          </div>
          ${cond ? `<div class="cond-pill" style="background:${cond.bg};top:16px;right:16px;font-size:20px;padding:8px 20px;">${cond.text}</div>` : ""}
          ${
            priceStr
              ? `<div class="price-circle">
                  <div class="price-kicker">Prix LivreZone</div>
                  <div class="price-big">${priceStr}</div>
                  <div class="price-cur">Dh</div>
                  ${hasPromo ? `<div class="price-old">${formatPrice(book.originalPrice!)} Dh</div>` : ""}
                </div>`
              : ""
          }
        </div>
      </div>

      <div class="caption-pill">
        <div class="caption-title" dir="auto">${headline}</div>
        ${subtitle ? `<div class="caption-sub" dir="auto">${subtitle}</div>` : ""}
      </div>
    </div>
  </div>
</body>
</html>`;
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col] || 1e-12;
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

function solveBookMatrix3d(bookW: number, bookH: number, dst: ReadonlyArray<[number, number]>): string {
  const src: Array<[number, number]> = [
    [0, 0],
    [bookW, 0],
    [bookW, bookH],
    [0, bookH],
  ];
  const A: number[][] = [];
  const B: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = src[i];
    const [x, y] = dst[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    B.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    B.push(y);
  }
  const [a, b, c, d, e, f, g, h] = solveLinearSystem(A, B);
  const m = [a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1];
  return `matrix3d(${m.map((v) => v.toFixed(8)).join(",")})`;
}

function buildMainLibrairieHtml(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const book = input.books[0] ?? { title: "Livre LivreZone", price: 0 };
  const isStory = spec.id === "story";
  const plan = resolveMainLibrairiePlan(input.scenePlan);
  const hand = resolveMainLibrairieHand(input.handTone);
  const showOverlay = input.showOverlay !== false;

  const bgUrl = escapeHtml(input.backdropDataUri || `/marketing/${plan.backdropFile}`);
  const handUrl = escapeHtml(input.handDataUri || `/marketing/${hand.handFile}`);

  const topBadge = escapeHtml((input.topBadge || "DISPONIBLE SUR LIVREZONE").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || book.title || "Sélection LivreZone", 60));
  const subtitleText =
    input.subtitle?.trim() ||
    book.categoryName ||
    "Disponible sur LivreZone";

  const priceStr = formatPrice(book.price);
  const hasPromo = Boolean(!book.isFreeEbook && book.originalPrice && book.originalPrice > book.price && book.price > 0);
  const promoPct =
    hasPromo && book.originalPrice
      ? Math.max(5, Math.round(((book.originalPrice - book.price) / book.originalPrice) * 100))
      : 0;
  const cond = conditionMeta(book.condition, book.isFreeEbook);
  const displayPrice = book.isFreeEbook ? "GRATUIT" : priceStr;

  // Coordonnées macro 756x1344 mises à l'échelle exactement sur 1080x1920 (ratio 10/7)
  const S = 1080 / 756;
  const rawTL: [number, number] = [47 * S, 307 * S];
  const rawTR: [number, number] = [578 * S, 241 * S];
  const rawBR: [number, number] = [716 * S, 1000 * S];
  const rawBL: [number, number] = [155 * S, 1101 * S];

  const dstQuad: Array<[number, number]> = plan.mirrored
    ? [
        [1080 - rawTR[0], rawTR[1]],
        [1080 - rawTL[0], rawTL[1]],
        [1080 - rawBL[0], rawBL[1]],
        [1080 - rawBR[0], rawBR[1]],
      ]
    : [rawTL, rawTR, rawBR, rawBL];

  const bookW = 520;
  const bookH = 770;
  const mat3d = solveBookMatrix3d(bookW, bookH, dstQuad);
  const clipPath = plan.mirrored
    ? "polygon(0% 0%, 96.7% 0%, 98.7% 2.5%, 100% 5.5%, 100% 100%, 0% 100%)"
    : "polygon(3.3% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 5.5%, 1.3% 2.5%)";
  const spineGradient = plan.mirrored
    ? "right: 0; background: linear-gradient(270deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.08) 1.8%, rgba(255,255,255,0.16) 2.8%, rgba(0,0,0,0.16) 3.8%, transparent 7.0%);"
    : "left: 0; background: linear-gradient(90deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.08) 1.8%, rgba(255,255,255,0.16) 2.8%, rgba(0,0,0,0.16) 3.8%, transparent 7.0%);";
  const handShadow = plan.mirrored ? "-8px 7px 14px rgba(10,8,20,0.34)" : "8px 7px 14px rgba(10,8,20,0.34)";
  const stageTop = isStory ? 0 : -235;

  const priceBg =
    theme.id === "violet-royal"
      ? "linear-gradient(145deg, #F97316 0%, #ea580c 100%)"
      : theme.id === "orange-promo"
        ? "linear-gradient(145deg, #1a0a40 0%, #6D28D9 100%)"
        : `linear-gradient(145deg, ${theme.priceColor} 0%, #1a0a40 120%)`;

  const badgeSideCss = plan.mirrored ? "left: 36px;" : "right: 36px;";
  const pricePosCss = plan.mirrored
    ? `left: ${isStory ? 38 : 34}px; bottom: ${isStory ? 392 : 146}px;`
    : `right: ${isStory ? 38 : 34}px; bottom: ${isStory ? 392 : 146}px;`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .canvas {
    background: #140a2a;
    padding: 0;
  }
  .photo-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .photo-scrim {
    position: absolute;
    inset: 0;
    z-index: 2;
    background: linear-gradient(
      180deg,
      rgba(15, 7, 36, 0.44) 0%,
      rgba(15, 7, 36, 0.04) 24%,
      rgba(15, 7, 36, 0.05) 68%,
      rgba(15, 7, 36, 0.62) 100%
    );
    pointer-events: none;
  }
  .hand-stage {
    position: absolute;
    left: 0;
    top: ${stageTop}px;
    width: 1080px;
    height: 1920px;
    z-index: 4;
    pointer-events: none;
  }
  .book-warped {
    position: absolute;
    top: 0;
    left: 0;
    width: ${bookW}px;
    height: ${bookH}px;
    transform-origin: 0 0;
    transform: ${mat3d};
    clip-path: ${clipPath};
    overflow: hidden;
    background: #f8fafc;
  }
  .book-warped img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    filter: brightness(0.96) contrast(1.03);
  }
  .spine-fold {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 100%;
    ${spineGradient}
    pointer-events: none;
  }
  .paper-sheen {
    position: absolute;
    inset: 0;
    background: linear-gradient(140deg, rgba(255,255,255,0.08) 0%, transparent 45%, rgba(0,0,0,0.10) 100%);
    pointer-events: none;
  }
  .hand-cutout {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    pointer-events: none;
    ${plan.mirrored ? "transform: scaleX(-1);" : ""}
    filter: drop-shadow(${handShadow});
  }
  .ui-shell {
    position: relative;
    z-index: 10;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: ${isStory ? spec.safeTop : 28}px 42px ${isStory ? spec.safeBottom : 26}px;
    pointer-events: none;
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .top-badge {
    background: ${theme.topBadgeBg};
    color: ${theme.topBadgeText};
    font-size: ${isStory ? 19 : 17}px;
    font-weight: 900;
    letter-spacing: 0.9px;
    padding: ${isStory ? "10px 22px" : "8px 18px"};
    border-radius: 999px;
    box-shadow: 0 10px 24px rgba(10, 4, 28, 0.38);
  }
  .floating-tags {
    position: absolute;
    top: ${isStory ? 286 : 112}px;
    ${badgeSideCss}
    z-index: 20;
    display: flex;
    flex-direction: column;
    align-items: ${plan.mirrored ? "flex-start" : "flex-end"};
    gap: 8px;
  }
  .float-pill {
    padding: 7px 16px;
    border-radius: 999px;
    font-size: ${isStory ? 19 : 17}px;
    font-weight: 900;
    letter-spacing: 0.7px;
    color: #ffffff;
    border: 2.5px solid rgba(255,255,255,0.94);
    box-shadow: 0 8px 20px rgba(10, 4, 28, 0.36);
  }
  .price-circle {
    position: absolute;
    ${pricePosCss}
    z-index: 25;
    width: ${isStory ? 214 : 186}px;
    height: ${isStory ? 214 : 186}px;
    border-radius: 50%;
    background: ${priceBg};
    color: #ffffff;
    border: 5px solid #ffffff;
    box-shadow: 0 18px 38px rgba(10, 4, 28, 0.45);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    transform: rotate(${plan.mirrored ? "-6deg" : "6deg"});
    padding: 10px;
  }
  .price-kicker {
    font-size: ${isStory ? 15 : 13}px;
    font-weight: 800;
    opacity: 0.94;
    letter-spacing: 0.3px;
  }
  .price-big {
    font-size: ${book.isFreeEbook ? (isStory ? 36 : 31) : (isStory ? 56 : 48)}px;
    font-weight: 900;
    line-height: 1;
    margin-top: 2px;
  }
  .price-cur {
    font-size: ${isStory ? 20 : 18}px;
    font-weight: 800;
    letter-spacing: 1px;
  }
  .price-old {
    font-size: ${isStory ? 21 : 19}px;
    font-weight: 800;
    text-decoration: line-through;
    text-decoration-thickness: 3px;
    opacity: 0.95;
    margin-top: 2px;
  }
  .caption-card {
    align-self: center;
    width: 100%;
    max-width: ${isStory ? 960 : 980}px;
    background: rgba(255, 255, 255, 0.95);
    border: 1.5px solid rgba(109, 40, 217, 0.16);
    border-radius: 22px;
    padding: ${isStory ? "16px 26px" : "13px 22px"};
    box-shadow: 0 16px 38px rgba(10, 4, 28, 0.36);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
  }
  .caption-main {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .caption-title {
    font-size: ${isStory ? 30 : 25}px;
    font-weight: 900;
    color: #0F172A;
    line-height: 1.15;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .caption-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    font-size: ${isStory ? 19 : 17}px;
    font-weight: 700;
    color: #475569;
  }
  .meta-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .cta-chip {
    flex-shrink: 0;
    background: #6D28D9;
    color: #ffffff;
    font-size: ${isStory ? 19 : 17}px;
    font-weight: 900;
    padding: ${isStory ? "12px 20px" : "10px 16px"};
    border-radius: 14px;
    letter-spacing: 0.2px;
    box-shadow: 0 8px 18px rgba(109, 40, 217, 0.28);
  }
</style>
</head>
<body>
  <div class="canvas">
    <img class="photo-bg" src="${bgUrl}" alt="" />
    ${showOverlay ? `<div class="photo-scrim"></div>` : ""}

    <div class="hand-stage">
      <div class="book-warped">
        ${book.coverDataUri ? `<img src="${escapeHtml(book.coverDataUri)}" alt="">` : placeholderCoverHtml(book.title)}
        <div class="spine-fold"></div>
        <div class="paper-sheen"></div>
      </div>
      <img class="hand-cutout" src="${handUrl}" alt="" />
    </div>

    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    ${
      showOverlay
        ? `
      ${
        cond || hasPromo
          ? `<div class="floating-tags">
              ${cond ? `<div class="float-pill" style="background:${cond.bg};">${cond.text}</div>` : ""}
              ${hasPromo ? `<div class="float-pill" style="background:#ef4444;">-${promoPct}%</div>` : ""}
            </div>`
          : ""
      }
      ${
        displayPrice
          ? `<div class="price-circle">
              <div class="price-kicker">${book.isFreeEbook ? "Ebook LivreZone" : "Prix LivreZone"}</div>
              <div class="price-big">${displayPrice}</div>
              ${book.isFreeEbook ? "" : `<div class="price-cur">Dh</div>`}
              ${hasPromo ? `<div class="price-old">${formatPrice(book.originalPrice!)} Dh</div>` : ""}
            </div>`
          : ""
      }
      <div class="ui-shell">
        <div class="header">
          ${livreZonePillHtml(!isStory)}
          <div class="top-badge">${topBadge}</div>
        </div>

        <div class="caption-card">
          <div class="caption-main">
            <div class="caption-title" dir="auto">${headline}</div>
            <div class="caption-meta" dir="auto">
              ${book.author ? `<span class="meta-item">${userSvg("#6D28D9", 18)}<span>${escapeHtml(truncate(book.author, 28))}</span></span>` : ""}
              ${book.city ? `<span class="meta-item">${pinSvg("#F97316", 18)}<span>${escapeHtml(truncate(book.city, 20))}</span></span>` : ""}
              ${
                !book.author && !book.city
                  ? `<span>${escapeHtml(truncate(subtitleText, 64))}</span>`
                  : book.categoryName
                    ? `<span>• ${escapeHtml(truncate(book.categoryName, 24))}</span>`
                    : ""
              }
            </div>
          </div>
          <div class="cta-chip">livrezone.com</div>
        </div>
      </div>
    `
        : ""
    }
  </div>
</body>
</html>`;
}

export function buildTop3PodiumHtml(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const books = input.books.slice(0, 3);
  const hero = books[0] ?? { title: "Sélection LivreZone", price: 0 };
  const others = books.slice(1, 3);
  const isStory = spec.id === "story";

  const topBadge = escapeHtml((input.topBadge || "TOP 3 DE LA SEMAINE").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || "3 Lectures Incontournables", 56));
  const subtitle = escapeHtml(truncate(input.subtitle || "Liens directs de chaque titre en 1er commentaire", 74));

  const heroPrice = priceText(hero);
  const heroPromo = Boolean(!hero.isFreeEbook && hero.originalPrice && hero.originalPrice > hero.price && hero.price > 0);
  const heroCond = conditionMeta(hero.condition, hero.isFreeEbook);

  const othersHtml = others
    .map((b, idx) => {
      const rank = idx + 2;
      const p = priceText(b);
      const hasPromo = Boolean(!b.isFreeEbook && b.originalPrice && b.originalPrice > b.price && b.price > 0);
      const cond = conditionMeta(b.condition, b.isFreeEbook);
      return `
        <div class="sub-card">
          <div class="sub-cover-wrap">
            ${b.coverDataUri ? `<img src="${escapeHtml(b.coverDataUri)}" alt="">` : placeholderCoverHtml(b.title)}
            <div class="rank-pill">#${rank}</div>
            ${cond ? `<div class="cond-pill" style="background:${cond.bg};font-size:13px;padding:4px 10px;top:8px;right:8px;">${cond.text}</div>` : ""}
          </div>
          <div class="sub-info">
            <div class="sub-title" dir="auto">${escapeHtml(truncate(b.title, 40))}</div>
            ${b.author ? `<div class="sub-author" dir="auto">${escapeHtml(truncate(b.author, 28))}</div>` : ""}
            ${
              p
                ? `<div class="sub-prices">
                    <span class="sub-price">${p}</span>
                    ${hasPromo ? `<span class="sub-old">${formatPrice(b.originalPrice!)} Dh</span>` : ""}
                  </div>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .header { position: relative; z-index: 5; display: flex; flex-direction: column; gap: ${isStory ? 16 : 12}px; }
  .header-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 22px; border-radius: 999px; box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .headline { font-size: ${isStory ? 54 : 46}px; font-weight: 900; color: ${theme.titleColor}; line-height: 1.06; letter-spacing: -1.2px; }
  .subtitle { font-size: ${isStory ? 24 : 21}px; font-weight: 600; color: ${theme.subtitleColor}; }
  .stage {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: flex; flex-direction: column; gap: ${isStory ? 24 : 18}px;
    padding: ${isStory ? "24px 0" : "18px 0"};
  }
  .hero-card {
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    border-radius: 26px; padding: ${isStory ? 26 : 20}px;
    display: flex; align-items: center; gap: 28px;
    flex: ${isStory ? "0 0 470px" : "0 0 380px"}; min-height: 0;
    box-shadow: 0 18px 40px rgba(10, 4, 28, 0.16);
  }
  .hero-cover-wrap {
    position: relative; height: 100%; aspect-ratio: 2 / 3;
    border-radius: 14px; overflow: hidden; flex-shrink: 0; background: #ffffff;
    box-shadow: 0 16px 34px rgba(10, 4, 28, 0.35);
  }
  .hero-cover-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .hero-rank {
    position: absolute; top: 10px; left: 10px;
    background: #F97316; color: #ffffff; font-size: 24px; font-weight: 900;
    padding: 6px 15px; border-radius: 999px; box-shadow: 0 6px 14px rgba(0,0,0,0.28);
  }
  .hero-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
  .hero-kicker { font-size: 18px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; color: ${theme.priceColor}; }
  .hero-title {
    font-size: ${isStory ? 36 : 32}px; font-weight: 900; color: ${theme.cardTitle}; line-height: 1.15;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden;
  }
  .hero-author { display: flex; align-items: center; gap: 8px; font-size: 21px; font-weight: 600; color: ${theme.subtitleColor}; }
  .hero-price-row { display: flex; align-items: baseline; flex-wrap: wrap; gap: 14px; margin-top: 4px; }
  .hero-price { font-size: ${isStory ? 56 : 48}px; font-weight: 900; color: ${theme.priceColor}; line-height: 1; }
  .hero-old { font-size: 32px; font-weight: 800; color: ${theme.oldPriceColor}; text-decoration: line-through; text-decoration-thickness: 4px; }
  .sub-grid {
    flex: 1; min-height: 0;
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: ${isStory ? 22 : 18}px;
  }
  .sub-card {
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    border-radius: 22px; padding: 16px;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    gap: 12px; min-height: 0; overflow: hidden;
  }
  .sub-cover-wrap {
    position: relative; flex: 1; min-height: 0; width: 100%;
    border-radius: 12px; overflow: hidden; display: flex; align-items: center; justify-content: center;
    background: ${theme.isDark ? "rgba(0,0,0,0.2)" : "#f8fafc"};
  }
  .sub-cover-wrap img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .rank-pill {
    position: absolute; top: 8px; left: 8px;
    background: #1a0a40; color: #ffffff; font-size: 18px; font-weight: 900; padding: 4px 12px; border-radius: 999px;
  }
  .sub-info { width: 100%; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; flex-shrink: 0; }
  .sub-title {
    font-size: ${isStory ? 23 : 21}px; font-weight: 800; color: ${theme.cardTitle}; line-height: 1.2;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .sub-author { font-size: 16px; font-weight: 600; color: ${theme.subtitleColor}; }
  .sub-prices { display: flex; align-items: baseline; justify-content: center; gap: 8px; }
  .sub-price { font-size: ${isStory ? 30 : 27}px; font-weight: 900; color: ${theme.priceColor}; }
  .sub-old { font-size: 20px; font-weight: 800; color: ${theme.oldPriceColor}; text-decoration: line-through; text-decoration-thickness: 3px; }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}
    <div class="header">
      <div class="header-top">
        ${livreZonePillHtml()}
        <div class="top-badge">${topBadge}</div>
      </div>
      <div class="headline" dir="auto">${headline}</div>
      <div class="subtitle" dir="auto">${subtitle}</div>
    </div>
    <div class="stage">
      <div class="hero-card">
        <div class="hero-cover-wrap">
          ${hero.coverDataUri ? `<img src="${escapeHtml(hero.coverDataUri)}" alt="">` : placeholderCoverHtml(hero.title)}
          <div class="hero-rank">#1</div>
          ${heroCond ? `<div class="cond-pill" style="background:${heroCond.bg};">${heroCond.text}</div>` : ""}
        </div>
        <div class="hero-meta">
          <div class="hero-kicker">${hero.isFreeEbook ? "Ebook Gratuit N°1" : "Coup de Cœur N°1"}</div>
          <div class="hero-title" dir="auto">${escapeHtml(truncate(hero.title, 56))}</div>
          ${
            hero.author || hero.city
              ? `<div class="hero-author" dir="auto">
                  ${hero.author ? `${userSvg(theme.subtitleColor, 20)}<span>${escapeHtml(truncate(hero.author, 28))}</span>` : ""}
                  ${hero.city ? `${pinSvg(theme.priceColor, 20)}<span>${escapeHtml(hero.city)}</span>` : ""}
                </div>`
              : ""
          }
          ${
            heroPrice
              ? `<div class="hero-price-row">
                  <span class="hero-price">${heroPrice}</span>
                  ${heroPromo ? `<span class="hero-old">${formatPrice(hero.originalPrice!)} Dh</span>` : ""}
                </div>`
              : ""
          }
        </div>
      </div>
      <div class="sub-grid">${othersHtml}</div>
    </div>
  </div>
</body>
</html>`;
}

function buildGrille4Html(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const books = input.books.slice(0, 4);
  const isStory = spec.id === "story";
  const topBadge = escapeHtml((input.topBadge || "COUPS DE CŒUR").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || "4 Livres à Découvrir Aujourd’hui", 56));
  const subtitle = escapeHtml(truncate(input.subtitle || "Retrouvez chaque lien en commentaire", 72));

  const cardsHtml = books
    .map((b, idx) => {
      const p = priceText(b);
      const hasPromo = Boolean(!b.isFreeEbook && b.originalPrice && b.originalPrice > b.price && b.price > 0);
      const cond = conditionMeta(b.condition, b.isFreeEbook);
      return `
        <div class="g-card">
          <div class="g-cover">
            ${b.coverDataUri ? `<img src="${escapeHtml(b.coverDataUri)}" alt="">` : placeholderCoverHtml(b.title)}
            <div class="rank-pill">#${idx + 1}</div>
            ${cond ? `<div class="cond-pill" style="background:${cond.bg};font-size:13px;padding:4px 10px;top:8px;right:8px;">${cond.text}</div>` : ""}
          </div>
          <div class="g-info">
            <div class="g-title" dir="auto">${escapeHtml(truncate(b.title, 36))}</div>
            ${
              p
                ? `<div class="g-prices">
                    <span class="g-price">${p}</span>
                    ${hasPromo ? `<span class="g-old">${formatPrice(b.originalPrice!)} Dh</span>` : ""}
                  </div>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .banner { position: relative; z-index: 5; display: flex; flex-direction: column; gap: 10px; }
  .banner-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 22px; border-radius: 999px; box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .headline { font-size: ${isStory ? 52 : 44}px; font-weight: 900; color: ${theme.titleColor}; line-height: 1.07; letter-spacing: -1px; }
  .subtitle { font-size: ${isStory ? 23 : 20}px; font-weight: 600; color: ${theme.subtitleColor}; }
  .grid-4 {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: ${isStory ? 22 : 18}px; padding: ${isStory ? "24px 0" : "18px 0"};
  }
  .g-card {
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    border-radius: 22px; padding: 14px;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    gap: 10px; min-height: 0; overflow: hidden; box-shadow: 0 12px 26px rgba(10, 4, 28, 0.14);
  }
  .g-cover {
    position: relative; flex: 1; min-height: 0; width: 100%;
    display: flex; align-items: center; justify-content: center;
    border-radius: 12px; overflow: hidden; background: ${theme.isDark ? "rgba(0,0,0,0.2)" : "#f8fafc"};
  }
  .g-cover img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .rank-pill {
    position: absolute; top: 8px; left: 8px;
    background: #1a0a40; color: #ffffff; font-size: 17px; font-weight: 900; padding: 4px 11px; border-radius: 999px;
  }
  .g-info { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 4px; flex-shrink: 0; }
  .g-title {
    font-size: 20px; font-weight: 800; color: ${theme.cardTitle}; text-align: center; line-height: 1.2;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .g-prices { display: flex; align-items: baseline; justify-content: center; gap: 8px; }
  .g-price { font-size: 26px; font-weight: 900; color: ${theme.priceColor}; }
  .g-old { font-size: 20px; font-weight: 800; color: ${theme.oldPriceColor}; text-decoration: line-through; text-decoration-thickness: 3px; }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}
    <div class="banner">
      <div class="banner-top">
        ${livreZonePillHtml()}
        <div class="top-badge">${topBadge}</div>
      </div>
      <div class="headline" dir="auto">${headline}</div>
      <div class="subtitle" dir="auto">${subtitle}</div>
    </div>
    <div class="grid-4">${cardsHtml}</div>
  </div>
</body>
</html>`;
}

function buildDuoLivresHtml(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const books = input.books.slice(0, 2);
  const isStory = spec.id === "story";
  const topBadge = escapeHtml((input.topBadge || "DUO DU JOUR").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || "2 Pépites à Lire Cette Semaine", 54));
  const subtitle = escapeHtml(truncate(input.subtitle || "Liens directs disponibles en commentaire", 72));

  const cardsHtml = books
    .map((b, idx) => {
      const p = priceText(b);
      const hasPromo = Boolean(!b.isFreeEbook && b.originalPrice && b.originalPrice > b.price && b.price > 0);
      const cond = conditionMeta(b.condition, b.isFreeEbook);
      return `
        <div class="duo-card">
          <div class="duo-cover">
            ${b.coverDataUri ? `<img src="${escapeHtml(b.coverDataUri)}" alt="">` : placeholderCoverHtml(b.title)}
            <div class="rank-pill">#${idx + 1}</div>
            ${cond ? `<div class="cond-pill" style="background:${cond.bg};font-size:15px;padding:5px 12px;top:10px;right:10px;">${cond.text}</div>` : ""}
          </div>
          <div class="duo-info">
            <div class="duo-title" dir="auto">${escapeHtml(truncate(b.title, 44))}</div>
            ${b.author ? `<div class="duo-author" dir="auto">${escapeHtml(truncate(b.author, 30))}</div>` : ""}
            ${
              p
                ? `<div class="duo-prices">
                    <span class="duo-price">${p}</span>
                    ${hasPromo ? `<span class="duo-old">${formatPrice(b.originalPrice!)} Dh</span>` : ""}
                  </div>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .banner { position: relative; z-index: 5; display: flex; flex-direction: column; gap: 12px; }
  .banner-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 22px; border-radius: 999px; box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .headline { font-size: ${isStory ? 54 : 46}px; font-weight: 900; color: ${theme.titleColor}; line-height: 1.07; letter-spacing: -1px; }
  .subtitle { font-size: ${isStory ? 24 : 21}px; font-weight: 600; color: ${theme.subtitleColor}; }
  .duo-stage {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: grid;
    grid-template-columns: ${isStory ? "1fr" : "repeat(2, minmax(0, 1fr))"};
    grid-template-rows: ${isStory ? "repeat(2, minmax(0, 1fr))" : "1fr"};
    gap: 24px; padding: ${isStory ? "26px 0" : "24px 0"};
  }
  .duo-card {
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    border-radius: 26px; padding: ${isStory ? 20 : 18}px;
    display: flex; flex-direction: ${isStory ? "row" : "column"}; align-items: center; justify-content: space-between;
    gap: ${isStory ? 24 : 16}px; min-height: 0; overflow: hidden; box-shadow: 0 16px 34px rgba(10, 4, 28, 0.16);
  }
  .duo-cover {
    position: relative;
    ${isStory ? "height: 100%; aspect-ratio: 2 / 3;" : "flex: 1; min-height: 0; width: 100%;"}
    border-radius: 14px; overflow: hidden; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    background: ${theme.isDark ? "rgba(0,0,0,0.2)" : "#f8fafc"};
  }
  .duo-cover img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .rank-pill {
    position: absolute; top: 10px; left: 10px;
    background: #F97316; color: #ffffff; font-size: 20px; font-weight: 900; padding: 5px 14px; border-radius: 999px;
  }
  .duo-info {
    flex: ${isStory ? "1" : "0 0 auto"}; min-width: 0; width: 100%;
    display: flex; flex-direction: column; align-items: ${isStory ? "flex-start" : "center"};
    text-align: ${isStory ? "left" : "center"}; gap: 8px;
  }
  .duo-title {
    font-size: ${isStory ? 30 : 25}px; font-weight: 900; color: ${theme.cardTitle}; line-height: 1.18;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden;
  }
  .duo-author { font-size: 19px; font-weight: 600; color: ${theme.subtitleColor}; }
  .duo-prices { display: flex; align-items: baseline; gap: 10px; margin-top: 4px; }
  .duo-price { font-size: ${isStory ? 44 : 36}px; font-weight: 900; color: ${theme.priceColor}; line-height: 1; }
  .duo-old { font-size: 26px; font-weight: 800; color: ${theme.oldPriceColor}; text-decoration: line-through; text-decoration-thickness: 3px; }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}
    <div class="banner">
      <div class="banner-top">
        ${livreZonePillHtml()}
        <div class="top-badge">${topBadge}</div>
      </div>
      <div class="headline" dir="auto">${headline}</div>
      <div class="subtitle" dir="auto">${subtitle}</div>
    </div>
    <div class="duo-stage">${cardsHtml}</div>
  </div>
</body>
</html>`;
}

function buildEbookGratuitHtml(input: SocialMockupInput, spec: FormatSpec, theme: ThemeSpec): string {
  const book = input.books[0] ?? { title: "Ebook Gratuit LivreZone", price: 0, isFreeEbook: true };
  const isStory = spec.id === "story";

  const topBadge = escapeHtml((input.topBadge || "EBOOK PDF GRATUIT").normalize("NFC").toUpperCase());
  const headline = escapeHtml(truncate(input.headline || book.title || "Ebook Gratuit PDF", 62));
  const subtitle = escapeHtml(
    truncate(
      input.subtitle || book.summary || "Œuvre libre de droit • Téléchargement gratuit sur LivreZone",
      110,
    ),
  );
  const license = escapeHtml(truncate(book.license || "Domaine public — Libre de droit", 48));
  const specsParts = [
    "Format PDF",
    book.pageCount ? `${book.pageCount} pages` : null,
    book.fileSizeLabel ? book.fileSizeLabel : null,
  ].filter(Boolean);

  const coverW = isStory ? 650 : 540;
  const coverH = isStory ? 920 : 710;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .header { position: relative; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 22px; border-radius: 999px; box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .center-stage {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: ${isStory ? "18px 0" : "10px 0"};
  }
  .cover-wrap {
    position: relative; max-width: ${coverW}px; max-height: ${coverH}px;
    display: flex; align-items: center; justify-content: center;
  }
  .cover-box {
    max-width: 100%; max-height: 100%; border-radius: 18px; overflow: hidden; background: #ffffff;
    box-shadow: 0 32px 72px rgba(10, 4, 28, 0.38), 0 10px 24px rgba(10, 4, 28, 0.2);
    border: 3px solid ${theme.isDark ? "rgba(255,255,255,0.28)" : "rgba(109,40,217,0.16)"};
  }
  .cover-box img {
    width: auto; height: auto; max-width: ${coverW}px; max-height: ${coverH}px;
    min-height: ${isStory ? 580 : 470}px; object-fit: contain; display: block;
  }
  .free-circle {
    position: absolute; left: -30px; bottom: 26px; z-index: 25;
    padding: 14px 24px; border-radius: 20px;
    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
    color: #ffffff; border: 4px solid #ffffff;
    box-shadow: 0 16px 34px rgba(10, 4, 28, 0.38);
    transform: rotate(-4deg); text-align: center;
  }
  .free-label { font-size: 32px; font-weight: 900; letter-spacing: 0.6px; line-height: 1; }
  .free-sub { font-size: 14px; font-weight: 800; letter-spacing: 0.8px; opacity: 0.95; margin-top: 4px; }
  .compact-info {
    position: relative; z-index: 5;
    display: flex; flex-direction: column; align-items: center; text-align: center;
    gap: ${isStory ? 12 : 9}px;
  }
  .star-title {
    font-size: ${isStory ? 38 : 32}px; font-weight: 900; color: ${theme.titleColor};
    line-height: 1.12; letter-spacing: -0.7px; max-width: 920px;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .meta-line {
    display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 14px;
    font-size: 20px; font-weight: 700; color: ${theme.subtitleColor};
  }
  .spec-pill {
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    color: ${theme.cardTitle}; padding: 6px 14px; border-radius: 999px; font-size: 17px; font-weight: 800;
  }
  .star-sub {
    font-size: 19px; font-weight: 500; color: ${theme.subtitleColor}; opacity: 0.92;
    max-width: 840px; line-height: 1.3;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; overflow: hidden;
  }
  .cta-bar {
    margin-top: 4px; background: ${theme.ctaBg}; color: ${theme.ctaText};
    font-size: 21px; font-weight: 900; padding: 12px 28px; border-radius: 999px;
    box-shadow: 0 12px 26px rgba(10, 4, 28, 0.25);
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="header">
      ${livreZonePillHtml()}
      <div class="top-badge">${topBadge}</div>
    </div>

    <div class="center-stage">
      <div class="cover-wrap">
        <div class="cover-box">
          ${book.coverDataUri ? `<img src="${escapeHtml(book.coverDataUri)}" alt="">` : placeholderCoverHtml(book.title)}
        </div>
        <div class="cond-pill" style="background:#059669;top:16px;right:16px;font-size:19px;padding:8px 20px;">PDF</div>
        <div class="free-circle">
          <div class="free-label">GRATUIT</div>
          <div class="free-sub">LIBRE DE DROIT</div>
        </div>
      </div>
    </div>

    <div class="compact-info">
      <div class="star-title" dir="auto">${headline}</div>
      <div class="meta-line" dir="auto">
        ${book.author ? `<span>${userSvg(theme.subtitleColor, 20)} ${escapeHtml(truncate(book.author, 32))}</span>` : ""}
        ${specsParts.map((sp) => `<span class="spec-pill">${escapeHtml(sp!)}</span>`).join("")}
        <span class="spec-pill">${license}</span>
      </div>
      ${subtitle ? `<div class="star-sub" dir="auto">${subtitle}</div>` : ""}
      <div class="cta-bar">Lien de téléchargement en 1er commentaire</div>
    </div>
  </div>
</body>
</html>`;
}

export function buildSocialMockupHtml(input: SocialMockupInput): string {
  const spec = MOCKUP_FORMATS[input.format] ?? MOCKUP_FORMATS.post;
  const theme = MOCKUP_THEMES[input.theme ?? "violet-royal"] ?? MOCKUP_THEMES["violet-royal"];

  switch (input.template) {
    case "selection-5":
      return buildSelection5Html(input, spec, theme);
    case "top-3-podium":
      return buildTop3PodiumHtml(input, spec, theme);
    case "grille-4":
      return buildGrille4Html(input, spec, theme);
    case "duo-livres":
      return buildDuoLivresHtml(input, spec, theme);
    case "livre-star":
      return buildLivreStarHtml(input, spec, theme);
    case "collection-flash":
      return buildCollectionFlashHtml(input, spec, theme);
    case "story-realiste":
      return buildStoryRealisteHtml(input, spec, theme);
    case "main-librairie":
      return buildMainLibrairieHtml(input, spec, theme);
    case "ebook-gratuit":
      return buildEbookGratuitHtml(input, spec, theme);
  }
}

export interface CaptionInput {
  network: SocialNetwork;
  template: MockupTemplateId;
  books: SocialBookItem[];
  categoryName?: string | null;
  targetUrl: string;
  headline?: string;
  topBadge?: string;
  /** Index optionnel (0..9) pour choisir déterministement une accroche de 1er commentaire côté React SSR. */
  commentSeed?: number;
}

export const FIRST_COMMENT_INTROS: readonly string[] = [
  "📚 N'hésitez pas à visiter notre site pour plus d'exploration et découvrir des centaines d'autres livres :",
  "✨ Envie de plus de choix ? Explorez tout notre catalogue de livres neufs et d'occasion ici :",
  "🔎 Découvrez encore plus de titres, romans et manuels disponibles partout au Maroc sur LivreZone :",
  "📖 Faites un tour sur notre plateforme pour explorer d'autres pépites et bonnes affaires lecture :",
  "🌟 Ne vous arrêtez pas là ! Visitez notre site pour parcourir toutes nos annonces du moment :",
  "📌 Pour commander ce titre ou explorer d'autres lectures à prix doux, rendez-vous sur notre site :",
  "💡 Vous cherchez un autre livre ? Parcourez notre catalogue complet mis à jour chaque jour :",
  "🛍️ Retrouvez cet ouvrage ainsi que des centaines d'autres références disponibles directement en ligne :",
  "🚀 Visitez LivreZone pour explorer tous nos rayons (romans, jeunesse, scolaire, universitaire) :",
  "🔖 Explorez notre sélection complète et trouvez votre prochaine lecture directement sur le site :",
];

function pickFirstCommentIntro(seed?: number): string {
  const n = FIRST_COMMENT_INTROS.length;
  const idx =
    typeof seed === "number" && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed)) % n
      : Math.floor(Math.random() * n);
  return FIRST_COMMENT_INTROS[idx];
}

/**
 * Génère le texte de description + commentaire prêt à insérer.
 * Règle Facebook/Instagram/LinkedIn : AUCUN lien URL dans le descriptif (pour éviter
 * la pénalisation d'algorithme), et pour les affiches multi-livres le lien
 * individuel de chaque livre est listé proprement dans le commentaire.
 * Seul WhatsApp (message direct sans commentaire) conserve le lien dans le texte.
 */
export function buildSocialCaption({
  network,
  template,
  books,
  categoryName,
  targetUrl,
  headline,
  topBadge,
  commentSeed,
}: CaptionInput): { postText: string; firstComment: string } {
  const cat = categoryName?.trim() || "Livres";
  const tagCat = cat
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "");
  const includeUrlInPost = network === "whatsapp";
  const commentIntro = pickFirstCommentIntro(commentSeed);

  if (
    template === "livre-star" ||
    template === "story-realiste" ||
    template === "main-librairie" ||
    template === "ebook-gratuit" ||
    books.length <= 1
  ) {
    const b = books[0];
    if (!b) {
      return {
        postText: includeUrlInPost
          ? `📚 Découvrez la sélection ${cat} sur LivreZone !\n👉 ${targetUrl}`
          : `📚 Découvrez la sélection ${cat} sur LivreZone !\n👇 Le lien direct est en commentaire !`,
        firstComment: `${commentIntro}\n🔗 Sélection ${cat} 👉 ${targetUrl}`,
      };
    }

    const itemUrl = b.url || targetUrl;
    const isEbook = template === "ebook-gratuit" || Boolean(b.isFreeEbook);
    const refPrefix = !isEbook && b.id ? `r-${b.id}-` : "";
    const price = isEbook ? "PDF GRATUIT (Libre de droit)" : b.price > 0 ? `${formatPrice(b.price)} Dh` : "";
    const oldPrice =
      !isEbook && b.originalPrice && b.originalPrice > b.price
        ? ` (au lieu de ${formatPrice(b.originalPrice)} Dh)`
        : "";
    const cond = isEbook ? null : conditionMeta(b.condition)?.text;
    const condTxt = cond ? ` • ${cond}` : "";
    const cityTxt = b.city ? ` à ${b.city}` : "";
    const ebookMeta = isEbook
      ? [b.pageCount ? `${b.pageCount} pages` : null, b.fileSizeLabel || null].filter(Boolean).join(" • ")
      : "";

    const ctaLine = includeUrlInPost
      ? isEbook
        ? `\n📥 Télécharger gratuitement le PDF : ${itemUrl}`
        : `\n👉 Voir l'annonce sur LivreZone : ${itemUrl}`
      : network === "instagram"
        ? `\n📲 Lien disponible en sticker Story / bio (ou demandez-le en commentaire) !`
        : isEbook
          ? `\n📥 Lien de téléchargement PDF gratuit dans le 1er commentaire 👇`
          : `\ncontactez nous via whatsapp pour plus d'information`;

    const postText =
      network === "linkedin"
        ? [
            `${isEbook ? "📥" : "📚"} ${refPrefix}${topBadge || (isEbook ? "Ebook PDF Gratuit" : "Livre Star du Jour")} — « ${b.title} »`,
            b.author ? `✍️ Auteur : ${b.author}` : "",
            !isEbook && b.isbn ? `📖 ISBN : ${b.isbn}` : "",
            price ? `${isEbook ? "🎁" : "💰"} ${price}${oldPrice}${condTxt}${cityTxt}${ebookMeta ? ` • ${ebookMeta}` : ""}` : "",
            b.summary ? `\n${truncate(b.summary, 350)}` : "",
            ctaLine,
            `\n#LivreZone #Lecture #${tagCat || (isEbook ? "EbookGratuit" : "Livres")} #Maroc`,
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `${isEbook ? "📥" : "⭐"} ${refPrefix}${topBadge || (isEbook ? "EBOOK PDF GRATUIT" : "LIVRE STAR DU JOUR")} : ${b.title}`,
            b.author ? `✍️ ${b.author}` : "",
            !isEbook && b.isbn ? `📖 ISBN : ${b.isbn}` : "",
            price ? `${isEbook ? "🎁" : "🔥"} ${price}${oldPrice}${condTxt}${cityTxt}${ebookMeta ? ` • ${ebookMeta}` : ""}` : "",
            b.summary ? `\n${truncate(b.summary, 350)}` : "",
            ctaLine,
            isEbook
              ? `\n#LivreZone #EbookGratuit #LectureGratuite #PDF #DomainePublic #Maroc`
              : `\n#LivreZone #${tagCat || "Livres"} #BonPlanLivre #Maroc`,
          ]
            .filter(Boolean)
            .join("\n");

    const firstComment = isEbook
      ? `${commentIntro}\n📥 Télécharger gratuitement « ${b.title} » (PDF) 👉 ${itemUrl}`
      : `${commentIntro}\n🔗 « ${b.title} » 👉 ${itemUrl}`;
    return { postText, firstComment };
  }

  const allEbooks = books.every((b) => b.isFreeEbook);
  const titleLine = headline?.trim() || topBadge?.trim() || `Sélection ${cat} sur LivreZone`;
  const lines = books.slice(0, 6).map((b, i) => {
    const p = priceText(b);
    const c = b.isFreeEbook ? null : conditionMeta(b.condition)?.text;
    const itemUrl = b.url || targetUrl;
    const refTag = !b.isFreeEbook && b.id ? `r-${b.id}-` : "";
    const isbnTag = !b.isFreeEbook && b.isbn ? ` • ISBN ${b.isbn}` : "";
    const base = `${i + 1}. ${refTag}${b.title}${p ? ` — ${p}` : ""}${c ? ` (${c})` : ""}${isbnTag}`;
    return includeUrlInPost ? `${base}\n   👉 ${itemUrl}` : base;
  });

  const postText = [
    `${allEbooks ? "📥" : "📚"} ${titleLine}`,
    "",
    ...lines,
    "",
    includeUrlInPost
      ? `👉 Découvrir toute la sélection sur LivreZone : ${targetUrl}`
      : network === "instagram"
        ? `📲 Liens disponibles en sticker Story / bio !`
        : allEbooks
          ? `📥 Tous les liens de téléchargement PDF gratuit sont dans le 1er commentaire 👇`
          : `contactez nous via whatsapp pour plus d'information`,
    allEbooks
      ? `\n#LivreZone #EbookGratuit #PDF #DomainePublic #Lecture`
      : `\n#LivreZone #${tagCat || "Livres"} #LivresMaroc #Lecture`,
  ].join("\n");

  const commentLines = books.slice(0, 6).map((b, i) => {
    const p = priceText(b);
    const itemUrl = b.url || targetUrl;
    return `${i + 1}. ${b.title}${p ? ` (${p})` : ""} 👉 ${itemUrl}`;
  });

  const firstComment = [
    commentIntro,
    "",
    ...commentLines,
    targetUrl ? `\n📚 Tout explorer : ${targetUrl}` : "",
  ]
    .filter((line, idx, arr) => !(line === "" && idx === arr.length - 1))
    .join("\n");

  return { postText, firstComment };
}

// ============================================================================
// MODE CARROUSEL (Facebook / Instagram / LinkedIn — max 10 slides)
// Structure : Slide 1 (Couverture) → Slides 2..N-1 (1 livre par slide) → Slide N (CTA).
// Format recommandé : post 4:5 (1080×1350). Compatible annonces & ebooks PDF gratuits.
// ============================================================================

export const CAROUSEL_MAX_BOOKS = 8; // 1 cover + 8 livres + 1 CTA = 10 slides max (limite Meta).

export type CarouselSlideKind = "cover" | "book" | "cta";

export interface CarouselSlideDescriptor {
  index: number;
  slideNumber: number;
  totalSlides: number;
  kind: CarouselSlideKind;
  filename: string;
  label: string;
  book?: SocialBookItem;
  bookRank?: number;
}

export interface CarouselMockupInput {
  format: MockupFormat;
  theme?: MockupThemeId;
  topBadge?: string;
  headline?: string;
  subtitle?: string;
  categoryName?: string | null;
  targetUrl?: string;
  ctaLabel?: string;
  books: SocialBookItem[];
  slideIndex: number;
  fontsCss?: string;
  showSafeGuides?: boolean;
}

function slugifySlideName(value: string): string {
  const cleaned = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  return cleaned || "livre";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Construit la liste ordonnée des slides d'un carrousel (max 10 slides au total).
 */
export function buildCarouselSlides(books: SocialBookItem[]): CarouselSlideDescriptor[] {
  const limited = books.slice(0, CAROUSEL_MAX_BOOKS);
  const totalSlides = limited.length + 2;
  const slides: CarouselSlideDescriptor[] = [
    {
      index: 0,
      slideNumber: 1,
      totalSlides,
      kind: "cover",
      filename: `${pad2(1)}-couverture.png`,
      label: "Couverture",
    },
  ];

  limited.forEach((book, idx) => {
    const slideNumber = idx + 2;
    slides.push({
      index: slideNumber - 1,
      slideNumber,
      totalSlides,
      kind: "book",
      filename: `${pad2(slideNumber)}-${slugifySlideName(book.title)}.png`,
      label: `${book.isFreeEbook ? "Ebook" : "Livre"} #${idx + 1} • ${truncate(book.title, 26)}`,
      book,
      bookRank: idx + 1,
    });
  });

  slides.push({
    index: totalSlides - 1,
    slideNumber: totalSlides,
    totalSlides,
    kind: "cta",
    filename: `${pad2(totalSlides)}-appel-action.png`,
    label: "Fin (Appel à l'action)",
  });

  return slides;
}

function arrowRightSvg(color: string, size = 22): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="width:${size}px;height:${size}px;flex-shrink:0;"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;
}

function bookmarkSvg(color: string, size = 26): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:${size}px;height:${size}px;flex-shrink:0;"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
}

function messageSvg(color: string, size = 26): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:${size}px;height:${size}px;flex-shrink:0;"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>`;
}

function shareSvg(color: string, size = 26): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:${size}px;height:${size}px;flex-shrink:0;"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/></svg>`;
}

function carouselFooterHtml(
  slideNumber: number,
  totalSlides: number,
  theme: ThemeSpec,
  showSwipe: boolean,
): string {
  const dots = Array.from({ length: totalSlides }, (_, idx) => {
    const active = idx + 1 === slideNumber;
    const dotBg = active
      ? theme.topBadgeBg
      : theme.isDark
        ? "rgba(255,255,255,0.28)"
        : "rgba(15,23,42,0.18)";
    return `<span style="display:inline-block;width:${active ? 34 : 10}px;height:10px;border-radius:999px;background:${dotBg};"></span>`;
  }).join("");

  const swipePill = showSwipe
    ? `<div style="display:inline-flex;align-items:center;gap:10px;background:${theme.ctaBg};color:${theme.ctaText};font-size:20px;font-weight:900;letter-spacing:0.3px;padding:10px 22px;border-radius:999px;box-shadow:0 10px 24px rgba(10,4,28,0.26);flex-shrink:0;">
        <span>Glissez</span>
        ${arrowRightSvg(theme.ctaText, 22)}
      </div>`
    : `<div style="font-size:19px;font-weight:800;color:${theme.footerText};letter-spacing:0.3px;">livrezone.com</div>`;

  return `
    <div style="position:relative;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:18px;padding-top:16px;border-top:1.5px solid ${theme.isDark ? "rgba(255,255,255,0.14)" : "rgba(15,23,42,0.10)"};flex-shrink:0;">
      <div style="display:inline-flex;align-items:center;gap:12px;">
        <span style="font-size:20px;font-weight:900;color:${theme.titleColor};letter-spacing:0.5px;">${slideNumber}/${totalSlides}</span>
        <div style="display:inline-flex;align-items:center;gap:7px;">${dots}</div>
      </div>
      ${swipePill}
    </div>
  `;
}

function displayShortUrl(url?: string): string {
  if (!url) return "livrezone.com";
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") || "livrezone.com";
}

function buildCarouselCoverHtml(
  input: CarouselMockupInput,
  spec: FormatSpec,
  theme: ThemeSpec,
  slide: CarouselSlideDescriptor,
  books: SocialBookItem[],
): string {
  const isStory = spec.id === "story";
  const allEbooks = books.length > 0 && books.every((b) => b.isFreeEbook);
  const count = books.length;

  const topBadge = escapeHtml(
    (input.topBadge || (allEbooks ? "EBOOKS PDF GRATUITS" : "SÉLECTION LIVREZONE"))
      .normalize("NFC")
      .toUpperCase(),
  );
  const headline = escapeHtml(
    truncate(
      input.headline ||
        (allEbooks
          ? `${count} Ebooks Gratuits à Lire`
          : `${count} Livres à Ne Pas Rater`),
      58,
    ),
  );
  const subtitle = escapeHtml(
    truncate(
      input.subtitle ||
        (allEbooks
          ? "Œuvres libres de droit en PDF • Glissez pour découvrir"
          : "Sélection vérifiée sur LivreZone • Liens en 1er commentaire"),
      86,
    ),
  );

  // Éventail de 1 à 5 couvertures pour la slide d'accroche
  const fanBooks = books.slice(0, 5);
  const fanPresets: Record<number, Array<{ x: number; y: number; rot: number; scale: number; z: number }>> = {
    1: [{ x: 0, y: 0, rot: -1.5, scale: 1.05, z: 10 }],
    2: [
      { x: -120, y: 12, rot: -8, scale: 0.94, z: 5 },
      { x: 120, y: -6, rot: 7, scale: 1, z: 10 },
    ],
    3: [
      { x: -200, y: 24, rot: -12, scale: 0.86, z: 4 },
      { x: 200, y: 24, rot: 12, scale: 0.86, z: 5 },
      { x: 0, y: -12, rot: 0, scale: 1.02, z: 12 },
    ],
    4: [
      { x: -255, y: 34, rot: -14, scale: 0.8, z: 3 },
      { x: 255, y: 34, rot: 14, scale: 0.8, z: 4 },
      { x: -95, y: -4, rot: -5, scale: 0.94, z: 9 },
      { x: 95, y: -12, rot: 5, scale: 0.98, z: 12 },
    ],
    5: [
      { x: -290, y: 44, rot: -16, scale: 0.76, z: 2 },
      { x: 290, y: 44, rot: 16, scale: 0.76, z: 3 },
      { x: -145, y: 8, rot: -8, scale: 0.89, z: 6 },
      { x: 145, y: 8, rot: 8, scale: 0.89, z: 7 },
      { x: 0, y: -18, rot: 0, scale: 1.02, z: 14 },
    ],
  };
  const slots = fanPresets[Math.max(1, Math.min(5, fanBooks.length))] ?? fanPresets[1];
  const cardW = isStory ? 310 : 285;
  const cardH = isStory ? 465 : 425;

  const fanHtml = fanBooks
    .map((b, idx) => {
      const s = slots[idx] ?? slots[0];
      return `
        <div class="fan-card" style="width:${cardW}px;height:${cardH}px;transform:translate(${s.x}px, ${s.y}px) rotate(${s.rot}deg) scale(${s.scale});z-index:${s.z};">
          ${b.coverDataUri ? `<img src="${escapeHtml(b.coverDataUri)}" alt="">` : placeholderCoverHtml(b.title)}
        </div>
      `;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .header { position: relative; z-index: 6; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .top-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1.2px;
    padding: 10px 24px; border-radius: 999px; box-shadow: 0 8px 20px rgba(10,4,28,0.24);
  }
  .hero-copy {
    position: relative; z-index: 6; text-align: center;
    display: flex; flex-direction: column; align-items: center; gap: ${isStory ? 18 : 14}px;
    margin-top: ${isStory ? 36 : 24}px;
  }
  .headline {
    font-size: ${isStory ? 68 : 58}px; font-weight: 900; color: ${theme.titleColor};
    line-height: 1.04; letter-spacing: -1.6px; max-width: 940px;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden;
  }
  .subtitle {
    font-size: ${isStory ? 27 : 24}px; font-weight: 600; color: ${theme.subtitleColor};
    line-height: 1.3; max-width: 860px;
  }
  .fan-stage {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: flex; align-items: center; justify-content: center;
  }
  .fan-card {
    position: absolute;
    border-radius: 16px; overflow: hidden; background: #ffffff;
    border: 4px solid ${theme.isDark ? "rgba(255,255,255,0.92)" : "#ffffff"};
    box-shadow: 0 28px 60px rgba(10, 4, 28, 0.42), 0 8px 18px rgba(10, 4, 28, 0.22);
  }
  .fan-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .count-pill {
    position: relative; z-index: 8; align-self: center; margin-bottom: 18px;
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    color: ${theme.cardTitle}; font-size: 22px; font-weight: 800;
    padding: 10px 26px; border-radius: 999px;
    box-shadow: 0 10px 24px rgba(10, 4, 28, 0.16);
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="header">
      ${livreZonePillHtml()}
      <div class="top-badge">${topBadge}</div>
    </div>

    <div class="hero-copy">
      <div class="headline" dir="auto">${headline}</div>
      <div class="subtitle" dir="auto">${subtitle}</div>
    </div>

    <div class="fan-stage">${fanHtml}</div>

    <div class="count-pill">${count} ${allEbooks ? (count > 1 ? "ebooks PDF gratuits sélectionnés" : "ebook PDF gratuit") : (count > 1 ? "titres sélectionnés" : "titre sélectionné")}${input.categoryName ? ` • ${escapeHtml(input.categoryName)}` : ""}</div>

    ${carouselFooterHtml(slide.slideNumber, slide.totalSlides, theme, true)}
  </div>
</body>
</html>`;
}

function buildCarouselBookSlideHtml(
  input: CarouselMockupInput,
  spec: FormatSpec,
  theme: ThemeSpec,
  slide: CarouselSlideDescriptor,
  totalBooks: number,
): string {
  const book = slide.book ?? { title: "Livre LivreZone", price: 0 };
  const isStory = spec.id === "story";
  const isEbook = Boolean(book.isFreeEbook);
  const rank = slide.bookRank ?? 1;

  const cond = conditionMeta(book.condition, isEbook);
  const priceStr = formatPrice(book.price);
  const hasPromo = Boolean(!isEbook && book.originalPrice && book.originalPrice > book.price && book.price > 0);
  const discountPct = hasPromo
    ? Math.round(((book.originalPrice! - book.price) / book.originalPrice!) * 100)
    : 0;

  const coverW = isStory ? 620 : 540;
  const coverH = isStory ? 840 : 660;

  const ebookSpecs = isEbook
    ? [
        "PDF",
        book.pageCount ? `${book.pageCount} p.` : null,
        book.fileSizeLabel || null,
      ].filter(Boolean)
    : [];

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .header { position: relative; z-index: 6; display: flex; align-items: center; justify-content: space-between; gap: 14px; }
  .header-right { display: inline-flex; align-items: center; gap: 10px; }
  .rank-badge {
    background: ${theme.topBadgeBg}; color: ${theme.topBadgeText};
    font-size: 20px; font-weight: 900; letter-spacing: 1px;
    padding: 9px 22px; border-radius: 999px; box-shadow: 0 8px 20px rgba(10,4,28,0.22);
  }
  .cond-inline {
    color: #ffffff; font-size: 16px; font-weight: 900; letter-spacing: 0.9px;
    padding: 8px 16px; border-radius: 999px; border: 2px solid rgba(255,255,255,0.88);
    box-shadow: 0 6px 14px rgba(10,4,28,0.28);
  }
  .cover-stage {
    position: relative; z-index: 5; flex: 1; min-height: 0;
    display: flex; align-items: center; justify-content: center;
    padding: ${isStory ? "24px 0" : "18px 0"};
  }
  .cover-wrap {
    position: relative; max-width: ${coverW}px; max-height: ${coverH}px;
    display: flex; align-items: center; justify-content: center;
  }
  .cover-box {
    max-width: 100%; max-height: 100%; border-radius: 18px; overflow: hidden;
    background: #ffffff;
    box-shadow: 0 30px 68px rgba(10, 4, 28, 0.42), 0 10px 24px rgba(10, 4, 28, 0.22);
    border: 4px solid ${theme.isDark ? "rgba(255,255,255,0.9)" : "rgba(109,40,217,0.16)"};
  }
  .cover-box img {
    width: auto; height: auto; max-width: ${coverW}px; max-height: ${coverH}px;
    min-height: ${isStory ? 520 : 440}px; object-fit: contain; display: block;
  }
  .corner-sticker {
    position: absolute; left: -24px; bottom: 26px; z-index: 20;
    padding: 12px 22px; border-radius: 18px; border: 4px solid #ffffff;
    color: #ffffff; font-weight: 900; transform: rotate(-4deg);
    box-shadow: 0 14px 30px rgba(10, 4, 28, 0.36); text-align: center;
  }
  .info-card {
    position: relative; z-index: 6;
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    border-radius: 26px; padding: ${isStory ? "28px 30px" : "24px 28px"};
    display: flex; flex-direction: column; gap: 12px;
    box-shadow: 0 18px 40px rgba(10, 4, 28, 0.16);
    margin-bottom: 18px; flex-shrink: 0;
  }
  .book-title {
    font-size: ${isStory ? 40 : 35}px; font-weight: 900; color: ${theme.cardTitle};
    line-height: 1.12; letter-spacing: -0.7px;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .meta-row {
    display: flex; align-items: center; flex-wrap: wrap; gap: 16px;
    font-size: 21px; font-weight: 700; color: ${theme.subtitleColor};
  }
  .meta-item { display: inline-flex; align-items: center; gap: 7px; }
  .spec-chip {
    background: ${theme.isDark ? "rgba(255,255,255,0.14)" : "rgba(109,40,217,0.09)"};
    color: ${theme.cardTitle}; padding: 4px 14px; border-radius: 999px;
    font-size: 17px; font-weight: 800;
  }
  .summary {
    font-size: 20px; font-weight: 500; color: ${theme.subtitleColor}; opacity: 0.94;
    line-height: 1.35;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .bottom-price-row {
    display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 14px;
    margin-top: 2px;
  }
  .price-group { display: inline-flex; align-items: baseline; gap: 14px; flex-wrap: wrap; }
  .price-big { font-size: ${isStory ? 54 : 48}px; font-weight: 900; color: ${theme.priceColor}; line-height: 1; }
  .price-cur { font-size: 24px; font-weight: 800; color: ${theme.cardTitle}; }
  .old-price {
    font-size: 30px; font-weight: 800; color: ${theme.oldPriceColor};
    text-decoration: line-through; text-decoration-thickness: 4px;
  }
  .ref-note {
    font-size: 17px; font-weight: 700; color: ${theme.subtitleColor}; opacity: 0.85;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="header">
      ${livreZonePillHtml(true)}
      <div class="header-right">
        ${cond ? `<div class="cond-inline" style="background:${cond.bg};">${cond.text}</div>` : ""}
        <div class="rank-badge">${isEbook ? "EBOOK" : "LIVRE"} #${rank} / ${totalBooks}</div>
      </div>
    </div>

    <div class="cover-stage">
      <div class="cover-wrap">
        <div class="cover-box">
          ${book.coverDataUri ? `<img src="${escapeHtml(book.coverDataUri)}" alt="">` : placeholderCoverHtml(book.title)}
        </div>
        ${
          isEbook
            ? `<div class="corner-sticker" style="background:linear-gradient(135deg,#10b981 0%,#059669 100%);">
                <div style="font-size:28px;line-height:1;">GRATUIT</div>
                <div style="font-size:13px;letter-spacing:0.8px;margin-top:3px;">LIBRE DE DROIT</div>
              </div>`
            : discountPct > 0
              ? `<div class="corner-sticker" style="background:linear-gradient(135deg,#ef4444 0%,#dc2626 100%);">
                  <div style="font-size:34px;line-height:1;">-${discountPct}%</div>
                  <div style="font-size:13px;letter-spacing:0.8px;margin-top:3px;">PROMO</div>
                </div>`
              : ""
        }
      </div>
    </div>

    <div class="info-card">
      <div class="book-title" dir="auto">${escapeHtml(truncate(book.title, 70))}</div>
      <div class="meta-row" dir="auto">
        ${book.author ? `<span class="meta-item">${userSvg(theme.subtitleColor, 20)}<span>${escapeHtml(truncate(book.author, 32))}</span></span>` : ""}
        ${!isEbook && book.city ? `<span class="meta-item">${pinSvg(theme.priceColor, 20)}<span>${escapeHtml(book.city)}</span></span>` : ""}
        ${ebookSpecs.map((sp) => `<span class="spec-chip">${escapeHtml(sp!)}</span>`).join("")}
      </div>
      ${book.summary ? `<div class="summary" dir="auto">${escapeHtml(truncate(book.summary, 150))}</div>` : ""}
      <div class="bottom-price-row">
        <div class="price-group">
          ${
            isEbook
              ? `<span class="price-big" style="color:${theme.isDark ? "#34d399" : "#059669"};">PDF GRATUIT</span>`
              : priceStr
                ? `<span class="price-big">${priceStr}</span><span class="price-cur">Dh</span>${hasPromo ? `<span class="old-price">${formatPrice(book.originalPrice!)} Dh</span>` : ""}`
                : `<span class="price-big" style="font-size:34px;">Voir l’annonce</span>`
          }
        </div>
        ${!isEbook && book.id ? `<span class="ref-note">Réf. r-${book.id}</span>` : ""}
      </div>
    </div>

    ${carouselFooterHtml(slide.slideNumber, slide.totalSlides, theme, true)}
  </div>
</body>
</html>`;
}

function buildCarouselCtaHtml(
  input: CarouselMockupInput,
  spec: FormatSpec,
  theme: ThemeSpec,
  slide: CarouselSlideDescriptor,
  books: SocialBookItem[],
): string {
  const isStory = spec.id === "story";
  const allEbooks = books.length > 0 && books.every((b) => b.isFreeEbook);
  const cols = books.length <= 2 ? 2 : books.length <= 4 ? books.length : 4;
  const thumbW = cols === 2 ? 170 : cols === 3 ? 145 : 122;
  const thumbH = Math.round(thumbW * 1.48);

  const thumbsHtml = books
    .slice(0, 8)
    .map(
      (b, idx) => `
      <div class="thumb-item" style="width:${thumbW}px;">
        <div class="thumb-box" style="width:${thumbW}px;height:${thumbH}px;">
          ${b.coverDataUri ? `<img src="${escapeHtml(b.coverDataUri)}" alt="">` : placeholderCoverHtml(b.title)}
          <span class="thumb-num">${idx + 2}</span>
        </div>
      </div>`,
    )
    .join("");

  const ctaTitle = escapeHtml(
    input.ctaLabel ||
      (allEbooks
        ? "Téléchargez ces ebooks gratuitement"
        : "Un de ces livres vous intéresse ?"),
  );
  const ctaDesc = escapeHtml(
    allEbooks
      ? "Tous les liens PDF directs sont classés par numéro de slide dans le 1er commentaire."
      : "Retrouvez chaque annonce numérotée dans le 1er commentaire (ou contactez-nous sur WhatsApp).",
  );
  const shortUrl = escapeHtml(displayShortUrl(input.targetUrl));

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  ${baseDocumentCss(spec, theme, input.fontsCss)}
  .top-center { position: relative; z-index: 6; display: flex; justify-content: center; }
  .cta-stage {
    position: relative; z-index: 6; flex: 1; min-height: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: ${isStory ? 34 : 26}px; text-align: center;
  }
  .recap-grid {
    display: flex; flex-wrap: wrap; justify-content: center; gap: 16px;
    max-width: 820px;
  }
  .thumb-item { display: flex; flex-direction: column; align-items: center; }
  .thumb-box {
    position: relative; border-radius: 12px; overflow: hidden; background: #ffffff;
    border: 2.5px solid ${theme.isDark ? "rgba(255,255,255,0.85)" : "#ffffff"};
    box-shadow: 0 12px 26px rgba(10, 4, 28, 0.30);
  }
  .thumb-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .thumb-num {
    position: absolute; top: 6px; left: 6px;
    background: #1a0a40; color: #ffffff;
    font-size: 15px; font-weight: 900; padding: 2px 9px; border-radius: 999px;
  }
  .cta-headline {
    font-size: ${isStory ? 60 : 52}px; font-weight: 900; color: ${theme.titleColor};
    line-height: 1.07; letter-spacing: -1.3px; max-width: 880px;
  }
  .cta-desc {
    font-size: ${isStory ? 26 : 23}px; font-weight: 600; color: ${theme.subtitleColor};
    line-height: 1.38; max-width: 780px;
  }
  .url-pill {
    background: ${theme.ctaBg}; color: ${theme.ctaText};
    font-size: 27px; font-weight: 900; letter-spacing: -0.3px;
    padding: 18px 38px; border-radius: 999px;
    box-shadow: 0 16px 36px rgba(10, 4, 28, 0.28);
    max-width: 900px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .actions-row {
    display: inline-flex; align-items: center; justify-content: center; gap: 36px;
    background: ${theme.cardBg}; border: 1.5px solid ${theme.cardBorder};
    padding: 16px 34px; border-radius: 999px;
  }
  .action-item {
    display: inline-flex; align-items: center; gap: 10px;
    font-size: 21px; font-weight: 800; color: ${theme.cardTitle};
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-top"></div>
    <div class="glow-bottom"></div>
    ${safeGuidesOverlay(spec, input.showSafeGuides)}

    <div class="top-center">${livreZonePillHtml()}</div>

    <div class="cta-stage">
      ${books.length > 0 ? `<div class="recap-grid">${thumbsHtml}</div>` : ""}
      <div class="cta-headline" dir="auto">${ctaTitle}</div>
      <div class="cta-desc" dir="auto">${ctaDesc}</div>
      <div class="url-pill">${shortUrl}</div>
      <div class="actions-row">
        <span class="action-item">${bookmarkSvg(theme.priceColor, 26)}<span>Enregistrer</span></span>
        <span class="action-item">${messageSvg(theme.priceColor, 26)}<span>Commenter</span></span>
        <span class="action-item">${shareSvg(theme.priceColor, 26)}<span>Partager</span></span>
      </div>
    </div>

    ${carouselFooterHtml(slide.slideNumber, slide.totalSlides, theme, false)}
  </div>
</body>
</html>`;
}

/**
 * Rend le HTML d'une slide précise d'un carrousel (0 = couverture, 1..N = livres, dernier = CTA).
 */
export function buildCarouselSlideHtml(input: CarouselMockupInput): {
  html: string;
  slide: CarouselSlideDescriptor;
  slides: CarouselSlideDescriptor[];
} {
  const spec = MOCKUP_FORMATS[input.format] ?? MOCKUP_FORMATS.post;
  const theme = MOCKUP_THEMES[input.theme ?? "violet-royal"] ?? MOCKUP_THEMES["violet-royal"];
  const books = input.books.slice(0, CAROUSEL_MAX_BOOKS);
  const slides = buildCarouselSlides(books);
  const safeIdx = Math.max(0, Math.min(slides.length - 1, Math.floor(input.slideIndex)));
  const slide = slides[safeIdx];

  let html: string;
  if (slide.kind === "cover") {
    html = buildCarouselCoverHtml(input, spec, theme, slide, books);
  } else if (slide.kind === "cta") {
    html = buildCarouselCtaHtml(input, spec, theme, slide, books);
  } else {
    html = buildCarouselBookSlideHtml(input, spec, theme, slide, books.length);
  }

  return { html, slide, slides };
}

/**
 * Génère le texte de publication + le 1er commentaire numéroté par slide pour un carrousel.
 */
export function buildCarouselCaption({
  network,
  books,
  categoryName,
  targetUrl,
  headline,
  topBadge,
  commentSeed,
}: Omit<CaptionInput, "template">): { postText: string; firstComment: string } {
  const limited = books.slice(0, CAROUSEL_MAX_BOOKS);
  const allEbooks = limited.length > 0 && limited.every((b) => b.isFreeEbook);
  const cat = categoryName?.trim() || "Livres";
  const tagCat = cat
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "");
  const includeUrlInPost = network === "whatsapp";
  const commentIntro = pickFirstCommentIntro(commentSeed);
  const titleLine =
    headline?.trim() ||
    topBadge?.trim() ||
    (allEbooks ? `${limited.length} Ebooks PDF Gratuits` : `Sélection ${cat} — ${limited.length} livres`);

  const postLines = limited.map((b, i) => {
    const slideNum = i + 2;
    const p = priceText(b);
    const c = b.isFreeEbook ? null : conditionMeta(b.condition)?.text;
    const refTag = !b.isFreeEbook && b.id ? `r-${b.id}-` : "";
    const itemUrl = b.url || targetUrl;
    const base = `Slide ${slideNum} • ${refTag}${b.title}${p ? ` — ${p}` : ""}${c ? ` (${c})` : ""}`;
    return includeUrlInPost ? `${base}\n   👉 ${itemUrl}` : base;
  });

  const postText = [
    `${allEbooks ? "📥" : "📚"} ${titleLine}`,
    `👉 Faites glisser pour découvrir les ${limited.length} ${allEbooks ? "ebooks" : "titres"} !`,
    "",
    ...postLines,
    "",
    includeUrlInPost
      ? `👉 Tout découvrir sur LivreZone : ${targetUrl}`
      : network === "instagram"
        ? `📲 Enregistrez ce post pour ne pas le perdre ! Liens en bio / Story.`
        : allEbooks
          ? `📥 Tous les liens de téléchargement PDF gratuit sont classés par slide dans le 1er commentaire 👇`
          : `👇 Tous les liens numérotés par slide sont dans le 1er commentaire !`,
    allEbooks
      ? `\n#LivreZone #EbookGratuit #CarrouselLecture #PDF #DomainePublic #Maroc`
      : `\n#LivreZone #${tagCat || "Livres"} #Carrousel #LivresMaroc #Lecture`,
  ].join("\n");

  const commentLines = limited.map((b, i) => {
    const slideNum = i + 2;
    const p = priceText(b);
    const itemUrl = b.url || targetUrl;
    return `Slide ${slideNum} : ${b.title}${p ? ` (${p})` : ""} 👉 ${itemUrl}`;
  });

  const firstComment = [
    commentIntro,
    "",
    ...commentLines,
    targetUrl ? `\n📚 Tout explorer : ${targetUrl}` : "",
  ]
    .filter((line, idx, arr) => !(line === "" && idx === arr.length - 1))
    .join("\n");

  return { postText, firstComment };
}
