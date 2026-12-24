"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BookPlus,
  Check,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Settings,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import api from "@/lib/axios";
import { useToast } from "@/components/Toast";
import type { BookSearchItem } from "@/lib/books-api";
import { isbnQuery } from "@/lib/isbn";
import { getApiErrorMessage, getApiFieldErrors } from "@/lib/api-error";
import {
  attachUnassignedListings,
  classifyBookWithAi,
  createAdminBook,
  formatCategories,
  getAdminBook,
  getCategoryPath,
  getCategoryRules,
  isScolaireOrUnivPath,
  lookupExternalBook,
  searchAdminBooks,
  searchBookCovers,
  updateAdminBook,
  uploadBookCoverFile,
  uploadBookCoverUrl,
  type AdminBookDetail,
  type AdminBookSummary,
  type CoverCandidate,
  type ReferenceDataPayload,
  type SourceStatus,
} from "@/lib/admin-books-api";
import AdminBookScraperSettings from "@/components/admin/AdminBookScraperSettings";

interface AdminBooksClientProps {
  initialBookId?: number | null;
  initialIsbn?: string | null;
}

interface BookFormState {
  isbn_13: string;
  title: string;
  authors: string[];
  publisher: string;
  publication_date: string;
  page_count: string;
  language_id: string;
  indicative_price: string;
  indicative_price_currency: string;
  description: string;
  default_category_id: number | null;
  default_level_id: number | null;
  default_subject_id: number | null;
  breadcrumb: string;
  metadata_source: string;
  metadata_sources: string[];
}

const EMPTY_FORM: BookFormState = {
  isbn_13: "",
  title: "",
  authors: [],
  publisher: "",
  publication_date: "",
  page_count: "",
  language_id: "",
  indicative_price: "",
  indicative_price_currency: "MAD",
  description: "",
  default_category_id: null,
  default_level_id: null,
  default_subject_id: null,
  breadcrumb: "",
  metadata_source: "admin_manual",
  metadata_sources: [],
};

function bookToFormState(book: AdminBookDetail): BookFormState {
  return {
    isbn_13: book.isbn_13 || "",
    title: book.title || "",
    authors: Array.isArray(book.authors) ? book.authors : [],
    publisher: book.publisher || "",
    publication_date: book.publication_date || "",
    page_count: book.page_count ? String(book.page_count) : "",
    language_id: book.language_id ? String(book.language_id) : "",
    indicative_price: book.indicative_price !== null ? String(book.indicative_price) : "",
    indicative_price_currency: book.indicative_price_currency || "MAD",
    description: book.description || "",
    default_category_id: book.default_category_id,
    default_level_id: book.default_level_id,
    default_subject_id: book.default_subject_id,
    breadcrumb: book.breadcrumb || "",
    metadata_source: book.metadata_source || "",
    metadata_sources: Array.isArray(book.metadata_sources) ? book.metadata_sources : [],
  };
}

function statusBadgeClasses(status: SourceStatus["status"]): string {
  switch (status) {
    case "ok":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "rate_limited":
    case "blocked_antibot":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "error":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-gray-50 text-gray-600 border-gray-200";
  }
}

export default function AdminBooksClient({
  initialBookId = null,
  initialIsbn = null,
}: AdminBooksClientProps) {
  const { success, error: toastError, info, warning } = useToast();

  const [activeTab, setActiveTab] = useState<"manage" | "settings">("manage");

  const { data: refData } = useQuery<ReferenceDataPayload>({
    queryKey: ["reference-data"],
    staleTime: Infinity,
    queryFn: async () => {
      const res = await api.get("/reference-data");
      return {
        ...res.data,
        categories: formatCategories(res.data.categories || []),
      };
    },
  });

  // Barre de recherche unique (base books -> bascule auto vers scraper)
  const [searchTerm, setSearchTerm] = useState(initialIsbn || "");
  const [selectedTitleGuard, setSelectedTitleGuard] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<BookSearchItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingUnified, setSearchingUnified] = useState(false);
  const [searchStatusHint, setSearchStatusHint] = useState<string | null>(null);
  const [quickResults, setQuickResults] = useState<AdminBookSummary[]>([]);

  // Fiche courante (null => création)
  const [loadedBook, setLoadedBook] = useState<AdminBookDetail | null>(null);
  const [loadingBook, setLoadingBook] = useState(false);
  const [form, setForm] = useState<BookFormState>(() => ({
    ...EMPTY_FORM,
    isbn_13: initialIsbn || "",
  }));
  const [authorDraft, setAuthorDraft] = useState("");
  const [savingBook, setSavingBook] = useState(false);
  const [attachingListings, setAttachingListings] = useState(false);

  // Scraper & Couvertures
  const [sourceStatuses, setSourceStatuses] = useState<SourceStatus[]>([]);
  const [coverCandidates, setCoverCandidates] = useState<CoverCandidate[]>([]);
  const [searchingCovers, setSearchingCovers] = useState(false);
  const [classifying, setClassifying] = useState(false);

  // Couverture active (édition ou création)
  const [coverBust, setCoverBust] = useState(0);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [manualCoverUrl, setManualCoverUrl] = useState("");
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null);
  const [pendingCoverFilePreview, setPendingCoverFilePreview] = useState<string | null>(null);
  const [pendingCoverUrl, setPendingCoverUrl] = useState<string | null>(null);

  const resetToNewBook = useCallback((prefillIsbn = "", prefillTitle = "") => {
    setLoadedBook(null);
    setForm({ ...EMPTY_FORM, isbn_13: prefillIsbn, title: prefillTitle });
    setAuthorDraft("");
    setSourceStatuses([]);
    setCoverCandidates([]);
    setPendingCoverFile(null);
    setPendingCoverFilePreview(null);
    setPendingCoverUrl(null);
    setManualCoverUrl("");
  }, []);

  const loadBookById = useCallback(
    async (id: number) => {
      setLoadingBook(true);
      setShowSuggestions(false);
      setQuickResults([]);
      try {
        const book = await getAdminBook(id);
        setLoadedBook(book);
        setForm(bookToFormState(book));
        setSelectedTitleGuard(book.title);
        setSearchTerm(book.title);
        setSearchStatusHint(`Livre #${book.id} chargé depuis la base locale.`);
        setSourceStatuses([]);
        setCoverCandidates([]);
        setPendingCoverFile(null);
        setPendingCoverFilePreview(null);
        setPendingCoverUrl(null);
        setManualCoverUrl("");
        setCoverBust((v) => v + 1);
      } catch (err) {
        toastError(getApiErrorMessage(err, "Impossible de charger ce livre."));
      } finally {
        setLoadingBook(false);
      }
    },
    [toastError],
  );

  // Lookup externe direct + pré-remplissage automatique + sélection meilleure photo HD
  const runExternalScraperAndPrefill = useCallback(
    async (opts: { isbn?: string | null; title?: string | null; author?: string | null; keepExistingBook?: boolean }) => {
      const cleanIsbn = (opts.isbn || "").replace(/[\s-]/g, "").trim();
      const cleanTitle = (opts.title || "").trim();
      if (!cleanIsbn && !cleanTitle) {
        warning("Saisissez un ISBN ou un titre pour interroger les sources externes.");
        return;
      }

      setSearchingUnified(true);
      setShowSuggestions(false);
      setQuickResults([]);
      try {
        const res = await lookupExternalBook({
          isbn: cleanIsbn || null,
          title: cleanTitle || null,
          author: opts.author || null,
          probe_covers: true,
        });

        setSourceStatuses(res.sources_status || []);
        const covers = res.covers || [];
        setCoverCandidates(covers);

        if (!opts.keepExistingBook) {
          setLoadedBook(null);
        }

        const meta = res.metadata;
        const fullTitle = meta?.title
          ? meta.subtitle
            ? `${meta.title} : ${meta.subtitle}`
            : meta.title
          : "";

        if (res.found && meta) {
          setForm((prev) => {
            if (opts.keepExistingBook) {
              return {
                ...prev,
                isbn_13: prev.isbn_13 || meta.isbn_13 || cleanIsbn,
                title: prev.title || fullTitle,
                authors: prev.authors.length > 0 ? prev.authors : meta.authors || [],
                publisher: prev.publisher || meta.publisher || "",
                publication_date: prev.publication_date || meta.publication_date || "",
                page_count: prev.page_count || (meta.page_count ? String(meta.page_count) : ""),
                language_id: prev.language_id || (meta.language_id ? String(meta.language_id) : ""),
                description: prev.description || meta.description || "",
                indicative_price:
                  prev.indicative_price ||
                  (meta.indicative_price !== null ? String(meta.indicative_price) : ""),
                indicative_price_currency:
                  prev.indicative_price_currency || meta.indicative_price_currency || "MAD",
                metadata_source: meta.metadata_source || prev.metadata_source,
                metadata_sources: Array.from(
                  new Set([...prev.metadata_sources, ...(meta.metadata_sources || [])]),
                ),
              };
            }

            return {
              ...EMPTY_FORM,
              isbn_13: meta.isbn_13 || cleanIsbn,
              title: fullTitle || cleanTitle,
              authors: meta.authors || [],
              publisher: meta.publisher || "",
              publication_date: meta.publication_date || "",
              page_count: meta.page_count ? String(meta.page_count) : "",
              language_id: meta.language_id ? String(meta.language_id) : "",
              description: meta.description || "",
              indicative_price:
                meta.indicative_price !== null ? String(meta.indicative_price) : "",
              indicative_price_currency: meta.indicative_price_currency || "MAD",
              metadata_source: meta.metadata_source || "admin_manual",
              metadata_sources: meta.metadata_sources || [],
            };
          });

          if (!opts.keepExistingBook) {
            setPendingCoverFile(null);
            setPendingCoverFilePreview(null);
            // Par défaut, sélectionne automatiquement la meilleure photo HD (1ère du classement)
            setPendingCoverUrl(covers[0]?.url || null);
          }

          setSearchStatusHint(
            `Absent de books → fiche pré-remplie automatiquement depuis ${meta.metadata_sources.join(", ") || "le scraper"}.`,
          );
          success(
            covers[0]
              ? `Infos et meilleure couverture (${covers[0].width}×${covers[0].height} px) pré-remplies.`
              : "Infos récupérées (aucune couverture trouvée, importez depuis le PC ou une URL).",
          );
        } else {
          if (!opts.keepExistingBook) {
            resetToNewBook(cleanIsbn, cleanTitle);
          }
          setSearchStatusHint("Absent de books et aucune fiche externe trouvée — saisie manuelle prête.");
          warning("Aucune donnée externe trouvée. Complétez manuellement ci-dessous.");
        }
      } catch (err) {
        toastError(getApiErrorMessage(err, "Erreur lors de l'appel au scraper externe."));
      } finally {
        setSearchingUnified(false);
      }
    },
    [resetToNewBook, success, toastError, warning],
  );

  // Recherche unifiée : 1) cherche dans books, 2) si absent bascule directement sur le scraper
  const runUnifiedSearch = useCallback(
    async (rawTerm: string) => {
      const term = rawTerm.trim();
      if (!term) return;

      setSearchingUnified(true);
      setShowSuggestions(false);
      setQuickResults([]);
      try {
        const normalizedIsbn = isbnQuery(term);
        const strippedDigits = term.replace(/[\s-]/g, "");
        const looksLikeIsbn = Boolean(normalizedIsbn || /^\d{10,13}$/.test(strippedDigits));
        const queryVal = normalizedIsbn || (looksLikeIsbn ? strippedDigits : term);

        const localRes = await searchAdminBooks({ q: queryVal, limit: 10 });

        if (localRes.data.length === 1) {
          await loadBookById(localRes.data[0].id);
          return;
        }

        if (localRes.data.length > 1) {
          setQuickResults(localRes.data);
          setSearchStatusHint(
            `${localRes.data.length} livres trouvés dans books — cliquez sur un résultat ou lancez le scraper externe.`,
          );
          return;
        }

        // Introuvable dans books -> bascule automatique sur le scraper externe !
        await runExternalScraperAndPrefill({
          isbn: looksLikeIsbn ? queryVal : null,
          title: looksLikeIsbn ? null : term,
          keepExistingBook: false,
        });
      } catch (err) {
        toastError(getApiErrorMessage(err, "Erreur lors de la recherche."));
      } finally {
        setSearchingUnified(false);
      }
    },
    [loadBookById, runExternalScraperAndPrefill, toastError],
  );

  // Pré-chargement optionnel depuis ?id= ou ?isbn=
  useEffect(() => {
    if (!initialBookId && !initialIsbn) return;
    const t = setTimeout(async () => {
      if (initialBookId) {
        await loadBookById(initialBookId);
      } else if (initialIsbn) {
        await runUnifiedSearch(initialIsbn);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [initialBookId, initialIsbn, loadBookById, runUnifiedSearch]);

  // Autocomplétion Meilisearch sur frappe
  useEffect(() => {
    const term = searchTerm.trim();
    const timer = setTimeout(async () => {
      if (term.length < 2 || (selectedTitleGuard !== null && term === selectedTitleGuard.trim())) {
        setSuggestions([]);
        setShowSuggestions(false);
        return;
      }
      try {
        const res = await api.get(`/books/autocomplete?q=${encodeURIComponent(term)}`);
        const items: BookSearchItem[] = Array.isArray(res.data) ? res.data : [];
        setSuggestions(items);
        setShowSuggestions(items.length > 0);
      } catch {
        setSuggestions([]);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [searchTerm, selectedTitleGuard]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runUnifiedSearch(searchTerm);
  };

  const handleQuickFilter = async (filterKey: "missing_cover" | "missing_category") => {
    setSearchingUnified(true);
    try {
      const res = await searchAdminBooks({ filter: filterKey, limit: 12 });
      setQuickResults(res.data || []);
      setSearchStatusHint(
        filterKey === "missing_cover"
          ? "Sélection de livres sans couverture dans books :"
          : "Sélection de livres sans catégorie dans books :",
      );
    } catch (err) {
      toastError(getApiErrorMessage(err, "Erreur lors du filtrage."));
    } finally {
      setSearchingUnified(false);
    }
  };

  // Taxonomie dérivée
  const selectedCategoryPath = useMemo(
    () => getCategoryPath(refData?.categories, form.default_category_id),
    [refData?.categories, form.default_category_id],
  );
  const rules = useMemo(
    () => getCategoryRules(refData?.categories, form.default_category_id),
    [refData?.categories, form.default_category_id],
  );
  const isScolOrUniv = useMemo(
    () => isScolaireOrUnivPath(selectedCategoryPath),
    [selectedCategoryPath],
  );

  const globalNaLevel = useMemo(
    () => refData?.levels?.find((l) => l.code === "NON_APPLICABLE") || rules.naLevel,
    [refData?.levels, rules.naLevel],
  );
  const globalNaSubject = useMemo(
    () =>
      refData?.categories?.flatMap((c) => c.subjects || []).find((s) => s.code === "NON_APPLICABLE") ||
      rules.naSubject,
    [refData?.categories, rules.naSubject],
  );

  const levelIsNA = !rules.levelApplicable || !isScolOrUniv;
  const subjectIsNA = !rules.subjectApplicable || !isScolOrUniv;
  const levelOptions = levelIsNA ? (globalNaLevel ? [globalNaLevel] : []) : rules.levels;
  const subjectOptions = subjectIsNA ? (globalNaSubject ? [globalNaSubject] : []) : rules.subjects;

  const l1Categories = refData?.categories || [];
  const l2Categories = selectedCategoryPath[0]?.children || [];
  const l3Categories = selectedCategoryPath[1]?.children || [];

  const handleCategoryChange = (newCategoryId: number | null) => {
    setForm((prev) => {
      let nextLevel = prev.default_level_id;
      let nextSubject = prev.default_subject_id;
      let nextBreadcrumb = prev.breadcrumb;

      if (newCategoryId) {
        const path = getCategoryPath(refData?.categories, newCategoryId);
        const r = getCategoryRules(refData?.categories, newCategoryId);
        const scolOrUniv = isScolaireOrUnivPath(path);

        if (!r.levelApplicable || !scolOrUniv) {
          nextLevel = globalNaLevel?.id ?? r.naLevel?.id ?? null;
        } else if (nextLevel && !r.levels.some((l) => l.id === nextLevel)) {
          nextLevel = null;
        }

        if (!r.subjectApplicable || !scolOrUniv) {
          nextSubject = globalNaSubject?.id ?? r.naSubject?.id ?? null;
        } else if (nextSubject && !r.subjects.some((s) => s.id === nextSubject)) {
          nextSubject = null;
        }

        if (path.length) {
          nextBreadcrumb = path.map((p) => p.name_fr).join(" > ");
        }
      } else {
        nextLevel = null;
        nextSubject = null;
      }

      return {
        ...prev,
        default_category_id: newCategoryId,
        default_level_id: nextLevel,
        default_subject_id: nextSubject,
        breadcrumb: nextBreadcrumb,
      };
    });
  };

  // Recherche d'autres couvertures (mode édition)
  const handleSearchMoreCovers = async () => {
    if (!loadedBook) return;
    setSearchingCovers(true);
    try {
      const res = await searchBookCovers(loadedBook.id, {
        title: form.title || loadedBook.title,
        author: form.authors[0] || null,
      });
      setCoverCandidates(res.covers || []);
      setSourceStatuses(res.sources_status || []);
      if ((res.covers || []).length === 0) {
        info("Aucune autre couverture trouvée automatiquement. Importez depuis le PC ou collez une URL.");
      }
    } catch (err) {
      toastError(getApiErrorMessage(err, "Erreur lors de la recherche de couvertures."));
    } finally {
      setSearchingCovers(false);
    }
  };

  // Choix ou import de couverture
  const handleUseCoverUrl = async (url: string) => {
    const clean = url.trim();
    if (!clean) return;
    if (!loadedBook) {
      setPendingCoverFile(null);
      setPendingCoverFilePreview(null);
      setPendingCoverUrl(clean);
      return;
    }

    setUploadingCover(true);
    try {
      const res = await uploadBookCoverUrl(loadedBook.id, clean);
      setLoadedBook(res.book);
      setCoverBust((v) => v + 1);
      setManualCoverUrl("");
      success(res.message || "Couverture remplacée avec succès.");
    } catch (err) {
      toastError(getApiErrorMessage(err, "Impossible d'importer cette image."));
    } finally {
      setUploadingCover(false);
    }
  };

  const handlePcFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!loadedBook) {
      setPendingCoverUrl(null);
      setPendingCoverFile(file);
      setPendingCoverFilePreview(URL.createObjectURL(file));
      success("Image importée depuis le PC (prête pour l'enregistrement).");
      return;
    }

    setUploadingCover(true);
    try {
      const res = await uploadBookCoverFile(loadedBook.id, file);
      setLoadedBook(res.book);
      setCoverBust((v) => v + 1);
      success(res.message || "Couverture importée depuis votre PC.");
    } catch (err) {
      toastError(getApiErrorMessage(err, "Erreur lors de l'import de l'image."));
    } finally {
      setUploadingCover(false);
    }
  };

  // Classification IA Gemini
  const handleClassifyAi = async () => {
    if (!form.title.trim()) {
      warning("Renseignez au moins le titre avant la classification IA.");
      return;
    }
    setClassifying(true);
    try {
      const langName =
        refData?.languages?.find((l) => String(l.id) === form.language_id)?.name_fr || null;
      const res = await classifyBookWithAi({
        isbn_13: form.isbn_13 || null,
        title: form.title.trim(),
        authors: form.authors,
        publisher: form.publisher || null,
        language: langName,
        description: form.description || null,
      });

      setForm((prev) => ({
        ...prev,
        default_category_id: res.default_category_id ?? prev.default_category_id,
        default_level_id: res.default_level_id ?? prev.default_level_id,
        default_subject_id: res.default_subject_id ?? prev.default_subject_id,
        breadcrumb: res.breadcrumb || prev.breadcrumb,
      }));
      success(
        `Classifié : ${res.category_parent} > ${res.category_child} (${res.level} / ${res.subject})`,
      );
    } catch (err) {
      toastError(getApiErrorMessage(err, "Erreur lors de la classification IA."));
    } finally {
      setClassifying(false);
    }
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      warning("Le titre est obligatoire.");
      return;
    }

    // Inclut un auteur encore saisi dans authorDraft si oubli de valider par Entrée
    const pendingAuthors = authorDraft
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const mergedAuthors =
      pendingAuthors.length > 0
        ? Array.from(new Set([...form.authors, ...pendingAuthors]))
        : form.authors;
    if (pendingAuthors.length > 0) {
      setForm((p) => ({ ...p, authors: mergedAuthors }));
      setAuthorDraft("");
    }

    setSavingBook(true);
    try {
      if (loadedBook) {
        const res = await updateAdminBook(loadedBook.id, {
          isbn_13: form.isbn_13.trim() || null,
          title: form.title.trim(),
          authors: mergedAuthors,
          publisher: form.publisher.trim() || null,
          publication_date: form.publication_date.trim() || null,
          page_count: form.page_count ? Number(form.page_count) : null,
          language_id: form.language_id ? Number(form.language_id) : null,
          indicative_price: form.indicative_price ? Number(form.indicative_price) : null,
          indicative_price_currency: form.indicative_price_currency || "MAD",
          description: form.description.trim() || null,
          default_category_id: form.default_category_id,
          default_level_id: form.default_level_id,
          default_subject_id: form.default_subject_id,
          breadcrumb: form.breadcrumb.trim() || null,
          metadata_source: form.metadata_source.trim() || null,
          metadata_sources: form.metadata_sources,
        });
        setLoadedBook(res.book);
        setForm(bookToFormState(res.book));
        success(res.message || "Livre mis à jour.");
      } else {
        const fd = new FormData();
        if (form.isbn_13.trim()) fd.append("isbn_13", form.isbn_13.trim());
        fd.append("title", form.title.trim());
        fd.append("authors", JSON.stringify(mergedAuthors));
        if (form.publisher.trim()) fd.append("publisher", form.publisher.trim());
        if (form.publication_date.trim()) fd.append("publication_date", form.publication_date.trim());
        if (form.page_count) fd.append("page_count", form.page_count);
        if (form.language_id) fd.append("language_id", form.language_id);
        if (form.indicative_price) fd.append("indicative_price", form.indicative_price);
        fd.append("indicative_price_currency", form.indicative_price_currency || "MAD");
        if (form.description.trim()) fd.append("description", form.description.trim());
        if (form.default_category_id)
          fd.append("default_category_id", String(form.default_category_id));
        if (form.default_level_id) fd.append("default_level_id", String(form.default_level_id));
        if (form.default_subject_id) fd.append("default_subject_id", String(form.default_subject_id));
        if (form.breadcrumb.trim()) fd.append("breadcrumb", form.breadcrumb.trim());
        if (form.metadata_source.trim()) fd.append("metadata_source", form.metadata_source.trim());
        form.metadata_sources.forEach((s) => fd.append("metadata_sources[]", s));

        if (pendingCoverFile) {
          fd.append("cover_image", pendingCoverFile);
        } else if (pendingCoverUrl) {
          fd.append("cover_import_url", pendingCoverUrl);
        }

        const res = await createAdminBook(fd);
        setLoadedBook(res.book);
        setForm(bookToFormState(res.book));
        setSelectedTitleGuard(res.book.title);
        setSearchTerm(res.book.title);
        setPendingCoverFile(null);
        setPendingCoverFilePreview(null);
        setPendingCoverUrl(null);
        setCoverBust((v) => v + 1);
        setSearchStatusHint(`Livre #${res.book.id} créé et synchronisé dans Meilisearch.`);
        success(res.message || "Livre ajouté au catalogue.");
      }
    } catch (err) {
      const firstFieldErr = Object.values(getApiFieldErrors(err)).flat()[0];
      toastError(firstFieldErr || getApiErrorMessage(err, "Erreur lors de l'enregistrement."));
    } finally {
      setSavingBook(false);
    }
  };

  const handleAttachListings = async () => {
    if (!loadedBook) return;
    setAttachingListings(true);
    try {
      const res = await attachUnassignedListings(loadedBook.id);
      setLoadedBook(res.book);
      success(res.message);
    } catch (err) {
      toastError(getApiErrorMessage(err, "Impossible de rattacher les annonces."));
    } finally {
      setAttachingListings(false);
    }
  };

  const commitAuthorDraft = () => {
    const parts = authorDraft
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setForm((prev) => ({
      ...prev,
      authors: Array.from(new Set([...prev.authors, ...parts])),
    }));
    setAuthorDraft("");
  };

  const activeCoverPreviewUrl = useMemo(() => {
    if (!loadedBook) {
      return pendingCoverFilePreview || pendingCoverUrl || null;
    }
    const base = loadedBook.cover_url || loadedBook.cover_source_url;
    if (!base) return null;
    const sep = base.includes("?") ? "&" : "?";
    return coverBust > 0 ? `${base}${sep}v=${coverBust}` : base;
  }, [loadedBook, pendingCoverFilePreview, pendingCoverUrl, coverBust]);

  const cleanIsbnForLink = form.isbn_13.replace(/[\s-]/g, "").trim();

  return (
    <div className="space-y-5">
      {/* En-tête + onglets */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2.5">
            <BookPlus className="h-7 w-7 text-[#F97316]" />
            Books Manage
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Une seule barre : cherche d’abord dans `books`, puis bascule automatiquement sur le
            scraper externe si le livre n’existe pas.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white border border-gray-200 p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab("manage")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer ${
              activeTab === "manage"
                ? "bg-[#F97316] text-white shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            <BookPlus className="h-4 w-4" />
            Livres
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer ${
              activeTab === "settings"
                ? "bg-[#F97316] text-white shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            <Settings className="h-4 w-4" />
            Paramètres
          </button>
        </div>
      </div>

      {activeTab === "settings" ? (
        <AdminBookScraperSettings />
      ) : (
        <div className="space-y-5">
          {/* Barre de recherche unique */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
            <form onSubmit={handleSearchSubmit} className="relative flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setSelectedTitleGuard(null);
                  }}
                  placeholder="Entrez un ISBN, un ID ou un titre (Entrée : cherche dans books puis sur le net)..."
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                />

                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-gray-200 rounded-xl shadow-xl max-h-80 overflow-y-auto divide-y divide-gray-100">
                    {suggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void loadBookById(item.id)}
                        className="w-full text-left px-4 py-2.5 hover:bg-orange-50/60 flex items-center gap-3 cursor-pointer"
                      >
                        <div className="w-8 h-11 rounded bg-gray-100 overflow-hidden shrink-0 flex items-center justify-center">
                          {item.cover_thumbnail_url || item.cover_url ? (
                            <img
                              src={item.cover_thumbnail_url || item.cover_url || ""}
                              alt={item.title || ""}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <BookPlus className="h-4 w-4 text-gray-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-gray-900 truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-gray-500 truncate">
                            #{item.id} · {item.isbn_13 || "Sans ISBN"} ·{" "}
                            {Array.isArray(item.authors)
                              ? item.authors.join(", ")
                              : item.authors || "Auteur inconnu"}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={searchingUnified}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#F97316] text-white text-sm font-black hover:bg-[#EA580C] disabled:opacity-60 cursor-pointer shrink-0"
              >
                {searchingUnified ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Rechercher
              </button>
            </form>

            {/* Ligne de statut + accès rapides discrets */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-gray-500">
                {searchStatusHint || "Saisissez un ISBN ou titre pour charger ou créer automatiquement."}
              </div>
              <div className="flex items-center gap-3 text-gray-500 font-semibold">
                <button
                  type="button"
                  onClick={() => void handleQuickFilter("missing_cover")}
                  className="hover:text-[#EA580C] cursor-pointer"
                >
                  Sans couverture
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => void handleQuickFilter("missing_category")}
                  className="hover:text-[#EA580C] cursor-pointer"
                >
                  Sans catégorie
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => {
                    resetToNewBook();
                    setSearchTerm("");
                    setSelectedTitleGuard(null);
                    setSearchStatusHint("Formulaire vierge prêt.");
                  }}
                  className="hover:text-[#EA580C] cursor-pointer"
                >
                  Nouveau vierge
                </button>
              </div>
            </div>

            {/* Statuts des sources lors d'un scraping */}
            {sourceStatuses.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {sourceStatuses.map((st) => (
                  <span
                    key={st.source}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusBadgeClasses(st.status)}`}
                    title={st.message}
                  >
                    <span className="font-bold">{st.name}:</span>
                    <span>{st.status === "ok" ? "ok" : st.message || st.status}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Choix multiple en base locale + passerelle scraper si aucun ne correspond */}
            {quickResults.length > 0 && (
              <div className="pt-2 border-t border-gray-100 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-gray-700">
                    Choisissez un livre dans `books` :
                  </span>
                  {searchTerm.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        void runExternalScraperAndPrefill({
                          isbn: isbnQuery(searchTerm) || null,
                          title: isbnQuery(searchTerm) ? null : searchTerm.trim(),
                          keepExistingBook: false,
                        })
                      }
                      className="text-[#6D28D9] font-bold hover:underline cursor-pointer"
                    >
                      Pas dans la liste → chercher sur le net →
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {quickResults.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => void loadBookById(b.id)}
                      className="flex items-center gap-2.5 p-2 rounded-xl border border-gray-200 bg-gray-50/50 text-left hover:border-[#F97316] cursor-pointer"
                    >
                      <div className="w-9 h-12 rounded bg-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {b.cover_thumbnail_url || b.cover_url ? (
                          <img
                            src={b.cover_thumbnail_url || b.cover_url || ""}
                            alt={b.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-amber-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-gray-900 truncate">{b.title}</div>
                        <div className="text-[11px] text-gray-500 truncate">
                          #{b.id} · {b.isbn_13 || "Sans ISBN"} · {b.listings_count} ann.
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {loadingBook ? (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 flex items-center justify-center gap-3 text-gray-500">
              <Loader2 className="h-5 w-5 animate-spin text-[#F97316]" />
              Chargement de la fiche livre...
            </div>
          ) : (
            <form onSubmit={handleSaveBook} className="space-y-5">
              {/* Bannière mode + actions contextuelles minimales */}
              <div className="bg-white rounded-2xl border border-orange-200 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-black ${
                      loadedBook
                        ? "bg-orange-100 text-[#EA580C]"
                        : "bg-[#F97316] text-white"
                    }`}
                  >
                    {loadedBook ? `Édition #${loadedBook.id}` : "Nouveau Livre"}
                  </span>
                  {loadedBook && (
                    <span className="text-xs text-gray-500">
                      {loadedBook.listings_count} annonce(s)
                    </span>
                  )}
                  {cleanIsbnForLink && (
                    <a
                      href={`https://isbnsearch.org/isbn/${encodeURIComponent(cleanIsbnForLink)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-gray-500 hover:text-[#EA580C] inline-flex items-center gap-1"
                    >
                      ISBNsearch.org <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {loadedBook && (
                    <Link
                      href={`/books/${loadedBook.id}`}
                      target="_blank"
                      className="text-xs font-bold text-gray-500 hover:text-[#EA580C] inline-flex items-center gap-1"
                    >
                      Fiche publique <ExternalLink className="h-3 w-3" />
                    </Link>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {loadedBook && loadedBook.unassigned_listings_count > 0 && (
                    <button
                      type="button"
                      disabled={attachingListings}
                      onClick={() => void handleAttachListings()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-black hover:bg-amber-600 cursor-pointer"
                    >
                      {attachingListings ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      Rattacher {loadedBook.unassigned_listings_count} annonce(s)
                    </button>
                  )}

                  {loadedBook && (
                    <button
                      type="button"
                      disabled={searchingUnified}
                      onClick={() =>
                        void runExternalScraperAndPrefill({
                          isbn: form.isbn_13 || null,
                          title: form.title || null,
                          author: form.authors[0] || null,
                          keepExistingBook: true,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-violet-200 bg-violet-50 text-violet-700 text-xs font-bold hover:bg-violet-100 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Compléter via scraper
                    </button>
                  )}
                </div>
              </div>

              {/* Grille principale : Formulaire (8 cols) + Choix Couverture HD (4 cols) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 space-y-5">
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          ISBN-13 / ISBN-10
                        </label>
                        <input
                          type="text"
                          value={form.isbn_13}
                          onChange={(e) => setForm((p) => ({ ...p, isbn_13: e.target.value }))}
                          placeholder="9782361240783"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Titre *
                        </label>
                        <input
                          type="text"
                          required
                          value={form.title}
                          onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                          placeholder="Titre complet du livre"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        />
                      </div>
                    </div>

                    {/* Auteurs (Entrée ou perte de focus ajoute automatiquement, sans bouton) */}
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Auteur(s)
                      </label>
                      {form.authors.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {form.authors.map((auth) => (
                            <span
                              key={auth}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 text-[#EA580C] text-xs font-bold border border-orange-200"
                            >
                              {auth}
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    authors: p.authors.filter((a) => a !== auth),
                                  }))
                                }
                                className="hover:text-red-600 cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <input
                        type="text"
                        value={authorDraft}
                        onChange={(e) => setAuthorDraft(e.target.value)}
                        onBlur={commitAuthorDraft}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitAuthorDraft();
                          }
                        }}
                        placeholder="Ajouter un auteur (Entrée ou virgule)"
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Éditeur
                        </label>
                        <input
                          type="text"
                          value={form.publisher}
                          onChange={(e) => setForm((p) => ({ ...p, publisher: e.target.value }))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Date publication
                        </label>
                        <input
                          type="text"
                          value={form.publication_date}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, publication_date: e.target.value }))
                          }
                          placeholder="2015-01-01"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Pages
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={form.page_count}
                          onChange={(e) => setForm((p) => ({ ...p, page_count: e.target.value }))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Langue
                        </label>
                        <select
                          value={form.language_id}
                          onChange={(e) => setForm((p) => ({ ...p, language_id: e.target.value }))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        >
                          <option value="">-- Non renseignée --</option>
                          {(refData?.languages || []).map((lang) => (
                            <option key={lang.id} value={lang.id}>
                              {lang.name_fr} ({lang.code})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Prix indicatif
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={form.indicative_price}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, indicative_price: e.target.value }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Devise
                        </label>
                        <input
                          type="text"
                          maxLength={3}
                          value={form.indicative_price_currency}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              indicative_price_currency: e.target.value.toUpperCase(),
                            }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Description / Résumé
                      </label>
                      <textarea
                        rows={4}
                        value={form.description}
                        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                      />
                    </div>
                  </div>

                  {/* Taxonomie + Classifier IA */}
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                      <h3 className="text-sm font-black text-gray-900">Taxonomie</h3>
                      <button
                        type="button"
                        disabled={classifying}
                        onClick={() => void handleClassifyAi()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-black hover:opacity-95 disabled:opacity-60 cursor-pointer"
                      >
                        {classifying ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Classifier par IA
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Catégorie parente
                        </label>
                        <select
                          value={selectedCategoryPath[0]?.id || ""}
                          onChange={(e) =>
                            handleCategoryChange(e.target.value ? Number(e.target.value) : null)
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        >
                          <option value="">-- Choisir --</option>
                          {l1Categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name_fr}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Sous-catégorie
                        </label>
                        <select
                          disabled={l2Categories.length === 0}
                          value={selectedCategoryPath[1]?.id || ""}
                          onChange={(e) => {
                            const val = e.target.value
                              ? Number(e.target.value)
                              : selectedCategoryPath[0]?.id || null;
                            handleCategoryChange(val);
                          }}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white disabled:bg-gray-50 focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        >
                          <option value="">-- Choisir --</option>
                          {l2Categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name_fr}
                            </option>
                          ))}
                        </select>
                      </div>

                      {l3Categories.length > 0 && (
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-gray-700 mb-1">
                            Spécialité
                          </label>
                          <select
                            value={selectedCategoryPath[2]?.id || ""}
                            onChange={(e) => {
                              const val = e.target.value
                                ? Number(e.target.value)
                                : selectedCategoryPath[1]?.id || null;
                              handleCategoryChange(val);
                            }}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                          >
                            <option value="">-- Choisir --</option>
                            {l3Categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name_fr}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Niveau
                        </label>
                        <select
                          disabled={levelIsNA}
                          value={form.default_level_id || ""}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              default_level_id: e.target.value ? Number(e.target.value) : null,
                            }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white disabled:bg-gray-50 focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        >
                          <option value="">-- Aucun --</option>
                          {levelOptions.map((lvl) => (
                            <option key={lvl.id} value={lvl.id}>
                              {lvl.name_fr}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Matière
                        </label>
                        <select
                          disabled={subjectIsNA}
                          value={form.default_subject_id || ""}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              default_subject_id: e.target.value ? Number(e.target.value) : null,
                            }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white disabled:bg-gray-50 focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                        >
                          <option value="">-- Aucune --</option>
                          {subjectOptions.map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.name_fr}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Source métadonnées (compact) */}
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Source principale
                      </label>
                      <input
                        type="text"
                        value={form.metadata_source}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, metadata_source: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-mono focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Breadcrumb
                      </label>
                      <input
                        type="text"
                        value={form.breadcrumb}
                        onChange={(e) => setForm((p) => ({ ...p, breadcrumb: e.target.value }))}
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingBook}
                      className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-[#F97316] text-white font-black text-sm shadow-lg shadow-orange-500/25 hover:bg-[#EA580C] disabled:opacity-60 cursor-pointer"
                    >
                      {savingBook ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      {loadedBook ? "Enregistrer" : "Créer le livre"}
                    </button>
                  </div>
                </div>

                {/* Colonne droite : Couverture (meilleure choisie par défaut + galerie cliquable) */}
                <div className="lg:col-span-4 space-y-4">
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
                        <ImagePlus className="h-4 w-4 text-[#F97316]" />
                        Couverture
                      </h3>
                      {loadedBook?.cover_meta?.exists && loadedBook.cover_meta.width && (
                        <span
                          className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                            loadedBook.cover_meta.width >= 350
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {loadedBook.cover_meta.width}×{loadedBook.cover_meta.height} px
                        </span>
                      )}
                    </div>

                    <div className="relative aspect-[3/4] w-full rounded-xl bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center">
                      {activeCoverPreviewUrl ? (
                        <img
                          src={activeCoverPreviewUrl}
                          alt={form.title || "Couverture"}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-center p-4 text-gray-400 text-xs">
                          <AlertTriangle className="h-7 w-7 mx-auto mb-1.5 text-amber-400" />
                          Aucune couverture
                        </div>
                      )}
                      {uploadingCover && (
                        <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center text-white text-xs font-bold gap-2">
                          <Loader2 className="h-6 w-6 animate-spin" />
                          Mise à jour...
                        </div>
                      )}
                    </div>

                    {/* Galerie directe de choix (cliquer sur une vignette la sélectionne) */}
                    {coverCandidates.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-black text-gray-700">
                          Choisir une couverture ({coverCandidates.length})
                        </div>
                        <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-0.5">
                          {coverCandidates.map((cand) => {
                            const isSelected = !loadedBook && pendingCoverUrl === cand.url;
                            return (
                              <button
                                key={cand.url}
                                type="button"
                                disabled={uploadingCover}
                                onClick={() => void handleUseCoverUrl(cand.url)}
                                className={`group relative rounded-xl border p-1.5 text-left transition-all cursor-pointer ${
                                  isSelected
                                    ? "border-[#F97316] ring-2 ring-orange-500/20 bg-orange-50/40"
                                    : "border-gray-200 hover:border-[#F97316]"
                                }`}
                                title={`${cand.label} — ${cand.width || "?"}×${cand.height || "?"} px`}
                              >
                                <div className="aspect-[3/4] w-full rounded bg-white overflow-hidden flex items-center justify-center">
                                  <img
                                    src={cand.url}
                                    alt={cand.label}
                                    className="w-full h-full object-contain"
                                  />
                                </div>
                                <div className="mt-1 text-[10px] font-bold text-gray-600 truncate text-center">
                                  {cand.width && cand.height
                                    ? `${cand.width}×${cand.height}`
                                    : cand.source}
                                </div>
                                {isSelected && (
                                  <span className="absolute top-1 right-1 bg-[#F97316] text-white rounded-full p-0.5">
                                    <Check className="h-3 w-3" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* En mode édition uniquement : bouton pour rafraîchir les alternatives */}
                    {loadedBook && (
                      <button
                        type="button"
                        disabled={searchingCovers}
                        onClick={() => void handleSearchMoreCovers()}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gray-900 text-white text-xs font-bold hover:bg-black disabled:opacity-60 cursor-pointer"
                      >
                        {searchingCovers ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Search className="h-3.5 w-3.5" />
                        )}
                        Chercher d’autres couvertures
                      </button>
                    )}

                    {/* Import PC */}
                    <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-orange-300 bg-orange-50/50 text-[#EA580C] text-xs font-black hover:bg-orange-50 cursor-pointer">
                      <Upload className="h-4 w-4" />
                      Importer depuis le PC
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handlePcFileChange(e)}
                      />
                    </label>

                    {/* Import par URL directe */}
                    <div className="flex gap-1.5">
                      <input
                        type="url"
                        value={manualCoverUrl}
                        onChange={(e) => setManualCoverUrl(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleUseCoverUrl(manualCoverUrl);
                          }
                        }}
                        placeholder="Coller URL d’image (https://...)"
                        className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-xs focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
                      />
                      <button
                        type="button"
                        disabled={!manualCoverUrl.trim() || uploadingCover}
                        onClick={() => void handleUseCoverUrl(manualCoverUrl)}
                        className="px-3 py-2 rounded-xl bg-[#F97316] text-white text-xs font-bold hover:bg-[#EA580C] disabled:opacity-50 cursor-pointer"
                      >
                        OK
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
