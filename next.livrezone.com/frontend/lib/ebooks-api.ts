// Types et appels API partagés pour le catalogue d'ebooks PDF gratuits (libres de droit).
import { SITE_URL } from "@/lib/site-url";

export interface EbookItem {
  id: number;
  slug: string;
  title: string;
  author?: string | null;
  description?: string | null;
  category_code?: string | null;
  language: string;
  license: string;
  file_name: string;
  file_size: number;
  page_count?: number | null;
  cover_path?: string | null;
  cover_url?: string | null;
  public_url: string;
  download_url: string;
  downloads_count: number;
  is_published: boolean;
  published_at?: string | null;
  created_at?: string | null;
  file_path?: string;
  file_exists?: boolean;
}

export interface EbooksListResult {
  ok: boolean;
  data: EbookItem[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
}

const API_BASE = (
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "https://api-next.livrezone.com"
).replace(/\/api\/?$/, "");

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

export function resolveEbookCoverUrl(ebook: Pick<EbookItem, "cover_url" | "cover_path">): string | null {
  if (ebook.cover_url) return ebook.cover_url;
  if (ebook.cover_path) return `${API_BASE}/storage/${ebook.cover_path.replace(/^\/+/, "")}`;
  return null;
}

export function ebookPublicUrl(slug: string): string {
  return `${SITE_URL}/ebooks/${slug}`;
}

export function ebookDownloadUrl(slug: string): string {
  return `${API_BASE}/api/ebooks/${encodeURIComponent(slug)}/download`;
}

export function languageLabel(code?: string | null): string {
  switch ((code || "fr").toLowerCase()) {
    case "ar":
      return "Arabe";
    case "en":
      return "Anglais";
    case "es":
      return "Espagnol";
    default:
      return "Français";
  }
}

export async function getPublicEbooks(query: {
  search?: string;
  category?: string;
  language?: string;
  sort?: string;
  page?: number;
  limit?: number;
} = {}): Promise<EbooksListResult> {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.category) params.set("category", query.category);
  if (query.language) params.set("language", query.language);
  if (query.sort) params.set("sort", query.sort);
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(query.limit));

  const qs = params.toString();
  const url = `${API_BASE}/api/ebooks${qs ? `?${qs}` : ""}`;

  try {
    const res = await fetch(url, { next: { revalidate: 60 } });
    if (!res.ok) {
      return { ok: false, data: [], meta: { current_page: 1, last_page: 1, per_page: 24, total: 0 } };
    }
    const json = await res.json();
    return {
      ok: true,
      data: Array.isArray(json?.data) ? json.data : [],
      meta: json?.meta ?? { current_page: 1, last_page: 1, per_page: 24, total: 0 },
    };
  } catch {
    return { ok: false, data: [], meta: { current_page: 1, last_page: 1, per_page: 24, total: 0 } };
  }
}

export async function getPublicEbook(slug: string): Promise<EbookItem | null> {
  try {
    const res = await fetch(`${API_BASE}/api/ebooks/${encodeURIComponent(slug)}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data ?? null;
  } catch {
    return null;
  }
}
