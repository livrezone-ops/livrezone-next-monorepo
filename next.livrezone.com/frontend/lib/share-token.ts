// Encodage / décodage compact des liens de partage marketing (/partage?d=...).
// Purement isomorphe (navigateur + serveur) et protégé contre les open-redirects.
import { SITE_URL } from "./site-url";
import type {
  MainLibrairieHandTone,
  MainLibrairieScenePlan,
  MockupFormat,
  MockupTemplateId,
  MockupThemeId,
} from "./social-mockups";

export interface SharePayload {
  t: MockupTemplateId;
  f: MockupFormat;
  th: MockupThemeId;
  b?: string;
  h?: string;
  s?: string;
  cn?: string;
  u?: string;
  sp?: MainLibrairieScenePlan;
  ht?: MainLibrairieHandTone;
  ov?: boolean;
  ids: number[];
}

const VALID_TEMPLATES = new Set<MockupTemplateId>([
  "selection-5",
  "top-3-podium",
  "grille-4",
  "duo-livres",
  "livre-star",
  "collection-flash",
  "story-realiste",
  "main-librairie",
  "ebook-gratuit",
]);
const VALID_SCENE_PLANS = new Set<MainLibrairieScenePlan>([
  "etals",
  "rayons-bois",
  "moderne-claire",
]);
const VALID_HAND_TONES = new Set<MainLibrairieHandTone>(["mate", "claire", "foncee"]);
const VALID_FORMATS = new Set<MockupFormat>(["story", "post"]);
const VALID_THEMES = new Set<MockupThemeId>([
  "violet-royal",
  "orange-promo",
  "clair-editorial",
  "emeraude-savoir",
  "bleu-nuit",
  "sable-kraft",
  "bordeaux-classique",
  "noir-or",
]);

const ALLOWED_HOSTS = new Set(["livrezone.com", "www.livrezone.com", "next.livrezone.com"]);

/** Empêche tout open-redirect : n'autorise que les chemins locaux ou domaines LivreZone. */
export function sanitizeLivreZoneUrl(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return `${SITE_URL}/annonces`;
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return `${SITE_URL}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return parsed.toString();
    }
  } catch {
    // URL invalide
  }
  return `${SITE_URL}/annonces`;
}

export function encodeShareToken(payload: SharePayload): string {
  const json = JSON.stringify({
    t: payload.t,
    f: payload.f,
    th: payload.th,
    ...(payload.b ? { b: payload.b.slice(0, 60) } : {}),
    ...(payload.h ? { h: payload.h.slice(0, 120) } : {}),
    ...(payload.s ? { s: payload.s.slice(0, 180) } : {}),
    ...(payload.cn ? { cn: payload.cn.slice(0, 60) } : {}),
    ...(payload.u ? { u: sanitizeLivreZoneUrl(payload.u) } : {}),
    ...(payload.sp ? { sp: payload.sp } : {}),
    ...(payload.ht ? { ht: payload.ht } : {}),
    ...(payload.ov === false ? { ov: false } : {}),
    ids: payload.ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, 6),
  });

  // Pur TextEncoder/btoa (sans Buffer, dont le polyfill navigateur plante sur "base64url").
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeShareToken(token: string): SharePayload | null {
  if (!token || token.length > 2400 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return null;
  }
  try {
    const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const jsonStr = new TextDecoder().decode(bytes);

    const raw = JSON.parse(jsonStr) as Partial<SharePayload>;
    if (
      !raw ||
      !raw.t ||
      !VALID_TEMPLATES.has(raw.t) ||
      !raw.f ||
      !VALID_FORMATS.has(raw.f) ||
      !raw.th ||
      !VALID_THEMES.has(raw.th) ||
      !Array.isArray(raw.ids)
    ) {
      return null;
    }

    const ids = raw.ids
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 6);
    if (ids.length === 0) return null;

    return {
      t: raw.t,
      f: raw.f,
      th: raw.th,
      b: typeof raw.b === "string" ? raw.b.slice(0, 60) : undefined,
      h: typeof raw.h === "string" ? raw.h.slice(0, 120) : undefined,
      s: typeof raw.s === "string" ? raw.s.slice(0, 180) : undefined,
      cn: typeof raw.cn === "string" ? raw.cn.slice(0, 60) : undefined,
      u: sanitizeLivreZoneUrl(typeof raw.u === "string" ? raw.u : undefined),
      sp: raw.sp && VALID_SCENE_PLANS.has(raw.sp) ? raw.sp : undefined,
      ht: raw.ht && VALID_HAND_TONES.has(raw.ht) ? raw.ht : undefined,
      ov: raw.ov === false ? false : undefined,
      ids,
    };
  } catch {
    return null;
  }
}
