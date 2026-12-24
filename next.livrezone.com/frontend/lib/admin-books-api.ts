import api from "@/lib/axios";

export interface CategoryLevelItem {
  id: number;
  code: string;
  name_fr: string;
}

export interface CategorySubjectItem {
  id: number;
  code: string;
  name_fr: string;
}

export interface CategoryNode {
  id: number;
  name: string;
  name_fr: string;
  slug: string;
  children?: CategoryNode[];
  levels?: CategoryLevelItem[];
  subjects?: CategorySubjectItem[];
}

export interface RawCategory {
  id: number;
  name?: string;
  name_fr?: string;
  slug?: string;
  children?: RawCategory[];
  levels?: CategoryLevelItem[];
  subjects?: CategorySubjectItem[];
}

export interface LanguageItem {
  id: number;
  name_fr: string;
  code: string;
}

export interface LevelItem {
  id: number;
  name_fr: string;
  code: string;
  subjects?: CategorySubjectItem[];
}

export interface ReferenceDataPayload {
  categories: CategoryNode[];
  languages: LanguageItem[];
  levels: LevelItem[];
}

export interface CoverMeta {
  exists: boolean;
  filename: string | null;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  mime_type: string | null;
  source_url: string | null;
}

export interface AdminBookSummary {
  id: number;
  isbn_13: string | null;
  title: string;
  authors: string[];
  publisher: string | null;
  cover_path: string | null;
  cover_url: string | null;
  cover_thumbnail_url: string | null;
  default_category_id: number | null;
  category_name: string | null;
  listings_count: number;
  last_verified_at: string | null;
}

export interface AdminBookDetail {
  id: number;
  isbn_13: string | null;
  title: string;
  normalized_title: string | null;
  authors: string[];
  publisher: string | null;
  description: string | null;
  publication_date: string | null;
  language_id: number | null;
  language: LanguageItem | null;
  page_count: number | null;
  indicative_price: number | null;
  indicative_price_currency: string;
  cover_path: string | null;
  cover_source_url: string | null;
  cover_url: string | null;
  cover_thumbnail_url: string | null;
  cover_meta: CoverMeta;
  metadata_source: string | null;
  metadata_sources: string[];
  default_category_id: number | null;
  default_parent_category_id: number | null;
  default_level_id: number | null;
  default_subject_id: number | null;
  breadcrumb: string | null;
  last_verified_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  listings_count: number;
  unassigned_listings_count: number;
}

export interface CoverCandidate {
  url: string;
  source: string;
  label: string;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  mime_type: string | null;
  quality_score: number;
}

export interface SourceStatus {
  source: string;
  name: string;
  status: "ok" | "not_found" | "rate_limited" | "blocked_antibot" | "error" | "disabled";
  message: string;
  duration_ms: number;
}

export interface LookupMetadata {
  isbn_13: string | null;
  isbn_10: string | null;
  title: string | null;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  publication_date: string | null;
  description: string | null;
  page_count: number | null;
  language_code: string | null;
  language_id: number | null;
  language_name?: string | null;
  categories: string[];
  indicative_price: number | null;
  indicative_price_currency: string | null;
  metadata_source: string | null;
  metadata_sources: string[];
}

export interface LookupResponse {
  found: boolean;
  metadata: LookupMetadata;
  covers: CoverCandidate[];
  sources_status: SourceStatus[];
}

export interface CoversSearchResponse {
  covers: CoverCandidate[];
  sources_status: SourceStatus[];
}

export interface ClassifyResponse {
  category_parent: string | null;
  category_child: string | null;
  subject: string | null;
  level: string | null;
  default_category_id: number | null;
  default_level_id: number | null;
  default_subject_id: number | null;
  breadcrumb: string | null;
  model_used: string | null;
}

export interface ScraperSourceConfig {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  type: "native" | "custom_json" | "custom_html";
  url_template: string | null;
  has_api_key?: boolean;
  api_key_masked?: string | null;
  api_key?: string;
  clear_api_key?: boolean;
  headers: Record<string, string>;
  selectors: Record<string, string>;
}

export interface ScraperSettingsPayload {
  has_google_books_api_key: boolean;
  google_books_api_key_masked: string | null;
  has_gemini_api_key: boolean;
  gemini_api_key_masked: string | null;
  gemini_model: string;
  timeout_seconds: number;
  sources: ScraperSourceConfig[];
  service_url: string;
  has_internal_token: boolean;
}

export interface ScraperHealth {
  ok: boolean;
  message: string;
}

export function formatCategories(cats: RawCategory[]): CategoryNode[] {
  return cats.map((c) => {
    const nameFr = c.name || c.name_fr || "";
    return {
      id: c.id,
      name: nameFr,
      name_fr: nameFr,
      slug: c.slug || "",
      levels: c.levels || [],
      subjects: c.subjects || [],
      children: c.children ? formatCategories(c.children) : [],
    };
  });
}

export function findCategoryNode(
  cats: CategoryNode[] | undefined,
  id: number | null | undefined,
): CategoryNode | null {
  if (!id) return null;
  for (const c of cats || []) {
    if (c.id === id) return c;
    if (c.children) {
      const found = findCategoryNode(c.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function getCategoryPath(
  cats: CategoryNode[] | undefined,
  id: number | null | undefined,
): CategoryNode[] {
  if (!id) return [];
  for (const c of cats || []) {
    if (c.id === id) return [c];
    if (c.children) {
      const sub = getCategoryPath(c.children, id);
      if (sub.length) return [c, ...sub];
    }
  }
  return [];
}

export function getCategoryRules(
  cats: CategoryNode[] | undefined,
  categoryId: number | null | undefined,
) {
  const category = findCategoryNode(cats, categoryId);
  const levels = category?.levels || [];
  const subjects = category?.subjects || [];
  const naLevel = levels.find((l) => l.code === "NON_APPLICABLE");
  const naSubject = subjects.find((s) => s.code === "NON_APPLICABLE");
  const levelApplicable = !(levels.length === 0 || (levels.length === 1 && !!naLevel));
  const subjectApplicable = !(subjects.length === 0 || (subjects.length === 1 && !!naSubject));
  return { category, levels, subjects, naLevel, naSubject, levelApplicable, subjectApplicable };
}

export function isScolaireOrUnivPath(path: CategoryNode[]): boolean {
  const root = path[0];
  if (!root) return true;
  const name = (root.name_fr || root.name || root.slug || "").toLowerCase();
  return name.includes("scolaire") || name.includes("universitaire");
}

export async function searchAdminBooks(params: {
  q?: string;
  filter?: string;
  limit?: number;
}): Promise<{ data: AdminBookSummary[]; total: number }> {
  const res = await api.get("/admin/books", { params });
  return res.data;
}

export async function getAdminBook(id: number): Promise<AdminBookDetail> {
  const res = await api.get(`/admin/books/${id}`);
  return res.data.book;
}

export async function createAdminBook(
  formData: FormData,
): Promise<{ message: string; book: AdminBookDetail }> {
  const res = await api.post("/admin/books", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function updateAdminBook(
  id: number,
  payload: Record<string, unknown>,
): Promise<{ message: string; book: AdminBookDetail }> {
  const res = await api.post(`/admin/books/${id}`, payload);
  return res.data;
}

export async function uploadBookCoverFile(
  id: number,
  file: File,
): Promise<{ message: string; book: AdminBookDetail }> {
  const fd = new FormData();
  fd.append("cover_image", file);
  const res = await api.post(`/admin/books/${id}/cover`, fd, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function uploadBookCoverUrl(
  id: number,
  imageUrl: string,
): Promise<{ message: string; book: AdminBookDetail }> {
  const res = await api.post(`/admin/books/${id}/cover`, { image_url: imageUrl });
  return res.data;
}

export async function lookupExternalBook(payload: {
  isbn?: string | null;
  title?: string | null;
  author?: string | null;
  probe_covers?: boolean;
}): Promise<LookupResponse> {
  const res = await api.post("/admin/books/lookup", payload);
  return res.data;
}

export async function searchBookCovers(
  id: number,
  payload: { title?: string | null; author?: string | null },
): Promise<CoversSearchResponse> {
  const res = await api.post(`/admin/books/${id}/covers`, payload);
  return res.data;
}

export async function classifyBookWithAi(payload: {
  isbn_13?: string | null;
  title: string;
  authors?: string[];
  publisher?: string | null;
  language?: string | null;
  description?: string | null;
}): Promise<ClassifyResponse> {
  const res = await api.post("/admin/books/classify", payload);
  return res.data;
}

export async function attachUnassignedListings(
  id: number,
): Promise<{ message: string; attached_count: number; book: AdminBookDetail }> {
  const res = await api.post(`/admin/books/${id}/attach-listings`);
  return res.data;
}

export async function getScraperSettings(): Promise<{
  settings: ScraperSettingsPayload;
  health: ScraperHealth;
}> {
  const res = await api.get("/admin/books/scraper/settings");
  return res.data;
}

export async function updateScraperSettings(payload: Record<string, unknown>): Promise<{
  message: string;
  settings: ScraperSettingsPayload;
  health: ScraperHealth;
}> {
  const res = await api.post("/admin/books/scraper/settings", payload);
  return res.data;
}
