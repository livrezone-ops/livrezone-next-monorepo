"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import SmartCoverImage from "@/components/SmartCoverImage";
import { useQuery } from "@tanstack/react-query";
import api from "@/lib/axios";
import { Loader2, Search, Plus, Minus, ShieldAlert, X, Check, CheckCircle2, ImagePlus } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import Link from "next/link";
import type { BookSearchItem } from "@/lib/books-api";
import type { ListingImage } from "@/lib/listings-api";
import { compressImageFile, isAcceptedImageFile } from "@/lib/image-compression";
import { isbnQuery } from "@/lib/isbn";
import { getApiErrorMessage, getApiErrorStatus, getApiFieldErrors } from "@/lib/api-error";
import { calcDiscountPercent, toIntPrice } from "@/lib/price";

// Types pour les données de référence
interface CategoryNode {
  id: number;
  name: string;
  name_fr: string;
  slug: string;
  children?: CategoryNode[];
  levels?: Level[];
  subjects?: Subject[];
}

interface Language {
  id: number;
  name_fr: string;
  code: string;
}

interface Level {
  id: number;
  name_fr: string;
  code: string;
  subjects?: Subject[];
}

interface Subject {
  id: number;
  name_fr: string;
  code: string;
}

interface ReferenceData {
  categories: CategoryNode[];
  languages: Language[];
  levels: Level[];
  pricing?: {
    max_free_listings: number;
    max_listing_images?: {
      free: number;
      pro: number;
      premium: number;
    };
    pro_price: number;
    premium_price: number;
    promo_pro_free: boolean;
    pro_notification_delay_hours: number;
  };
}

interface RawCategory {
  id: number;
  name?: string;
  name_fr?: string;
  slug?: string;
  children?: RawCategory[];
  levels?: Level[];
  subjects?: Subject[];
}

// Schéma de validation Zod
const formSchema = z.object({
  book_id: z.number().optional().nullable(),
  title: z.string().min(3, "Le titre doit faire au moins 3 caractères"),
  author: z.string().max(255).optional().nullable(),
  publisher: z.string().max(255).optional().nullable(),
  description: z.string().optional(),
  book_condition: z.enum(["neuf", "occas"], { message: "Sélectionnez un état" }),
  price: z.number({ message: "Le prix est requis" }).int("Le prix doit être un nombre entier").min(0, "Le prix doit être positif"),
  discount_price: z.number().int("Le prix réduit doit être un nombre entier").min(0, "Le prix réduit doit être positif").optional().nullable(),
  quantity: z.number({ message: "La quantité est requise" }).int().min(1, "La quantité minimale est 1"),
  category_id: z.number({ message: "Sélectionnez une catégorie" }).min(1),
  level_id: z.number().optional().nullable(),
  subject_id: z.number().optional().nullable(),
  language_id: z.number().optional().nullable(),
  isbn_13: z.string().max(20).optional().nullable(),
}).refine((data) => {
  if (data.discount_price !== null && data.discount_price !== undefined) {
    return data.discount_price < data.price;
  }
  return true;
}, {
  message: "Le prix réduit doit être inférieur au prix normal",
  path: ["discount_price"],
});

type FormValues = z.infer<typeof formSchema>;

const isCompleteIsbnInput = (term: string): boolean => {
  if (isbnQuery(term)) return true;
  return /^\d{13}$/.test(term.replace(/[\s-]/g, ""));
};

const getBookLookupErrorMessage = (err: unknown): string => {
  const status = getApiErrorStatus(err);
  if (status === 429) {
    return "Trop de recherches rapides. Veuillez patienter quelques secondes puis réessayer.";
  }
  if (status && status !== 404) {
    return "Impossible de charger ce livre pour le moment. Réessayez ou remplissez les champs manuellement.";
  }
  return "Aucun livre trouvé. Vous pouvez remplir les champs manuellement ci-dessous.";
};

const getSubmitErrorMessage = (err: unknown): string => {
  const firstFieldError = Object.values(getApiFieldErrors(err)).flat()[0];
  const fallbackByStatus = (() => {
    const status = getApiErrorStatus(err);
    if (status === 403) return "Requête bloquée par la sécurité (403). Vérifiez le contenu saisi ou réessayez.";
    if (status === 413) return "Le total des images dépasse la taille maximale autorisée par le serveur.";
    if (status === 429) return "Trop de tentatives rapides. Veuillez patienter quelques secondes.";
    return "Une erreur est survenue lors de l'enregistrement.";
  })();
  return getApiErrorMessage(err, firstFieldError || fallbackByStatus);
};

export interface ListingFormProps {
  initialData?: FormValues & {
    id?: number;
    cover_path?: string | null;
    cover_source_url?: string | null;
    cover_url?: string | null;
    cover_thumbnail_url?: string | null;
    images?: ListingImage[];
    book?: {
      cover_path?: string | null;
      cover_url?: string | null;
    } | null;
  };
  onSubmitSuccess: (action?: "exit" | "add_another") => void;
  onCancel?: () => void;
  isEditMode?: boolean;
  onError?: (message: string) => void;
  /**
   * Endpoint de mise à jour personnalisé (ex. modération admin :
   * /admin/listings/{id}). Soumis en POST direct (pas de fake PUT),
   * la route admin étant déclarée en POST (contrainte WAF).
   */
  updateEndpoint?: string;
  /**
   * Identifiant (ou ISBN) d'un livre à pré-remplir au montage — création
   * uniquement. Utilisé par le bouton « Je veux vendre ce livre » de la
   * fiche livre (/annonces/create?book={id}) : charge /books/{id} et
   * renseigne titre, ISBN, auteur, éditeur, catégorie, prix indicatif…
   */
  prefillBookIdentifier?: string | number;
}

// Construit les valeurs initiales du formulaire depuis initialData (fonction pure).
// Lors de la création (pas de initialData), l'état du livre est pré-rempli avec
// l'activité principale déclarée sur le profil (profile_book_conditions).
const buildListingDefaultValues = (
  data?: ListingFormProps["initialData"],
  profileBookConditions?: string | null,
): Partial<FormValues> => ({
  book_id: data?.book_id ?? null,
  title: data?.title || "",
  author: data?.author || "",
  publisher: data?.publisher || "",
  description: data?.description || "",
  book_condition:
    data?.book_condition ??
    (profileBookConditions === "neuf" || profileBookConditions === "occas"
      ? profileBookConditions
      : "occas"),
  price: toIntPrice(data?.price) ?? undefined,
  discount_price: toIntPrice(data?.discount_price),
  quantity: data?.quantity ?? 1,
  category_id: data?.category_id || undefined,
  level_id: data?.level_id ?? null,
  subject_id: data?.subject_id ?? null,
  language_id: data?.language_id ?? null,
  isbn_13: data?.isbn_13 || "",
});

// Retrouve un nœud de catégorie (feuille incluse) dans l'arbre (fonction pure).
const findCategoryNode = (cats: CategoryNode[] | undefined, id: number | undefined): CategoryNode | null => {
  if (!id) return null;
  for (const c of cats || []) {
    if (c.id === id) return c;
    if (c.children) {
      const f = findCategoryNode(c.children, id);
      if (f) return f;
    }
  }
  return null;
};

// Retourne le chemin [L1, L2, L3] jusqu'à la catégorie (fonction pure).
const getCategoryPath = (cats: CategoryNode[] | undefined, id: number | undefined): CategoryNode[] => {
  if (!id) return [];
  for (const c of cats || []) {
    if (c.id === id) return [c];
    if (c.children) {
      const sub = getCategoryPath(c.children, id);
      if (sub.length) return [c, ...sub];
    }
  }
  return [];
};

// Résout les règles niveau/matière d'une catégorie (fonction pure, sans effet de bord).
const getCategoryRules = (cats: CategoryNode[] | undefined, categoryId: number | undefined) => {
  const category = findCategoryNode(cats, categoryId);
  const levels = category?.levels || [];
  const subjects = category?.subjects || [];
  const naLevel = levels.find((l) => l.code === "NON_APPLICABLE");
  const naSubject = subjects.find((s) => s.code === "NON_APPLICABLE");
  const levelApplicable = !(levels.length === 0 || (levels.length === 1 && !!naLevel));
  const subjectApplicable = !(subjects.length === 0 || (subjects.length === 1 && !!naSubject));
  return { category, levels, subjects, naLevel, naSubject, levelApplicable, subjectApplicable };
};

const PLACEHOLDER_COVER_MARKERS = [
  "no-cover",
  "no_cover",
  "nocover",
  "no-image",
  "no_image",
  "noimage",
  "image-not-available",
  "image_not_available",
  "not-available",
  "not_available",
  "placeholder",
  "default-cover",
  "default_cover",
  "missing-cover",
  "missing_cover",
  "coming-soon",
  "coming_soon",
  "pas-de-couverture",
  "sans-couverture",
];

const isPlaceholderCover = (url?: string | null): boolean => {
  if (!url) return true;
  const lower = url.toLowerCase();
  return PLACEHOLDER_COVER_MARKERS.some((marker) => lower.includes(marker));
};

const isUserUploadPath = (path?: string | null): boolean =>
  Boolean(path && (path.startsWith("covers/users/") || path.startsWith("book-covers/user-uploads/")));

interface ExternalCoverCandidate {
  url: string;
  width?: number | null;
  height?: number | null;
}

const toOptionalInt = (v: unknown): number | null => {
  if (v === "" || v === null || v === undefined) return null;
  const parsed = typeof v === "number" ? v : parseInt(String(v), 10);
  return Number.isFinite(parsed) ? parsed : null;
};

const FORM_FIELD_KEYS = new Set<keyof FormValues>([
  "book_id",
  "title",
  "author",
  "publisher",
  "description",
  "book_condition",
  "price",
  "discount_price",
  "quantity",
  "category_id",
  "level_id",
  "subject_id",
  "language_id",
  "isbn_13",
]);

const fieldBorderClass = (hasError: boolean): string =>
  hasError
    ? "border-red-500 bg-red-50/40 focus:border-red-500 focus:ring-2 focus:ring-red-200"
    : "border-slate-300 focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/20";

interface NewGalleryItem {
  id: string;
  file: File;
  previewUrl: string;
}

export default function ListingForm({ initialData, onSubmitSuccess, onCancel, isEditMode = false, onError, updateEndpoint, prefillBookIdentifier }: ListingFormProps) {
  const { user } = useAuth();

  const initialCatalogCover =
    initialData?.book?.cover_path && initialData?.book?.cover_url && !isPlaceholderCover(initialData.book.cover_url)
      ? initialData.book.cover_url
      : null;

  const initialCoverPreview = (() => {
    if (initialCatalogCover) return initialCatalogCover;
    if (initialData?.cover_url && !isPlaceholderCover(initialData.cover_url)) {
      return initialData.cover_url;
    }
    if (initialData?.cover_source_url && !isPlaceholderCover(initialData.cover_source_url)) {
      return initialData.cover_source_url;
    }
    return null;
  })();

  const initialPromotedCoverUrl =
    initialCatalogCover &&
    isUserUploadPath(initialData?.cover_path) &&
    initialData?.cover_url &&
    !isPlaceholderCover(initialData.cover_url) &&
    !(Array.isArray(initialData?.images) && initialData.images.some((img) => img.path === initialData.cover_path))
      ? initialData.cover_url
      : null;

  const [catalogCoverUrl, setCatalogCoverUrl] = useState<string | null>(initialCatalogCover);
  const [promotedCoverUrl, setPromotedCoverUrl] = useState<string | null>(initialPromotedCoverUrl);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(initialCoverPreview);
  const [coverSourceUrl, setCoverSourceUrl] = useState<string | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [galleryInputKey, setGalleryInputKey] = useState(0);

  const [existingGallery, setExistingGallery] = useState<ListingImage[]>(
    Array.isArray(initialData?.images) ? initialData.images : []
  );
  const [removedImageIds, setRemovedImageIds] = useState<number[]>([]);
  const [newGalleryItems, setNewGalleryItems] = useState<NewGalleryItem[]>([]);
  const [isCompressingImages, setIsCompressingImages] = useState(false);
  const [galleryNotice, setGalleryNotice] = useState<string | null>(null);

  const newGalleryRef = useRef<NewGalleryItem[]>([]);
  const coverBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    newGalleryRef.current = newGalleryItems;
  }, [newGalleryItems]);

  useEffect(() => {
    return () => {
      if (coverBlobUrlRef.current) {
        URL.revokeObjectURL(coverBlobUrlRef.current);
      }
      newGalleryRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const replaceCoverPreview = (nextPreview: string | null, isBlob = false) => {
    if (coverBlobUrlRef.current && coverBlobUrlRef.current !== nextPreview) {
      URL.revokeObjectURL(coverBlobUrlRef.current);
      coverBlobUrlRef.current = null;
    }
    if (isBlob && nextPreview) {
      coverBlobUrlRef.current = nextPreview;
    }
    setCoverPreview(nextPreview);
  };

  const [submitMode, setSubmitMode] = useState<"exit" | "add_another" | null>(null);
  const isSubmitting = submitMode !== null;

  // Recherche / Autocomplétion de livres
  const [bookSearchQuery, setBookSearchQuery] = useState("");
  const [bookSuggestions, setBookSuggestions] = useState<BookSearchItem[]>([]);
  const [suggestionsQuery, setSuggestionsQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isSearchingBooks, setIsSearchingBooks] = useState(false);
  const [bookSearchError, setBookSearchError] = useState<string | null>(null);
  // Titre du livre sélectionné (autocomplétion ou pré-remplissage) : évite de
  // relancer la recherche de suggestions quand le champ affiche ce titre.
  const [selectedBookTitle, setSelectedBookTitle] = useState<string | null>(null);
  // Recherche externe silencieuse (aucun impact sur `books`, annulable)
  const [isSearchingExternal, setIsSearchingExternal] = useState(false);
  const [externalStatusMessage, setExternalStatusMessage] = useState<string | null>(null);
  const [externalCoverCandidates, setExternalCoverCandidates] = useState<ExternalCoverCandidate[]>([]);
  const [failedExternalCoverUrls, setFailedExternalCoverUrls] = useState<string[]>([]);
  const failedExternalCoverUrlsRef = useRef<Set<string>>(new Set());
  const externalAbortRef = useRef<AbortController | null>(null);
  const lastExternalQueryRef = useRef<string | null>(null);

  const visibleExternalCovers = useMemo(
    () => externalCoverCandidates.filter((c) => !failedExternalCoverUrls.includes(c.url)),
    [externalCoverCandidates, failedExternalCoverUrls]
  );

  const resetExternalCoverCandidates = (next: ExternalCoverCandidate[] = []) => {
    failedExternalCoverUrlsRef.current = new Set();
    setFailedExternalCoverUrls([]);
    setExternalCoverCandidates(next);
  };

  const markExternalCoverFailed = (failedUrl: string) => {
    if (failedExternalCoverUrlsRef.current.has(failedUrl)) return;
    failedExternalCoverUrlsRef.current.add(failedUrl);
    const nextFailed = Array.from(failedExternalCoverUrlsRef.current);
    setFailedExternalCoverUrls(nextFailed);

    if (coverPreview === failedUrl && !coverFile && !catalogCoverUrl) {
      const nextCandidate = externalCoverCandidates.find((c) => !failedExternalCoverUrlsRef.current.has(c.url));
      if (nextCandidate) {
        replaceCoverPreview(nextCandidate.url);
        setCoverSourceUrl(nextCandidate.url);
      } else {
        replaceCoverPreview(null);
        setCoverSourceUrl(null);
      }
    }
  };

  const handleSelectExternalCover = (url: string) => {
    setGalleryNotice(null);
    setCatalogCoverUrl(null);
    setPromotedCoverUrl(null);
    setCoverFile(null);
    setRemoveCover(false);
    replaceCoverPreview(url);
    setCoverSourceUrl(url);
  };

  useEffect(() => {
    return () => {
      externalAbortRef.current?.abort();
    };
  }, []);

  const cancelExternalSearch = (showCancelledMessage = true) => {
    if (externalAbortRef.current) {
      externalAbortRef.current.abort();
      externalAbortRef.current = null;
    }
    setIsSearchingExternal(false);
    if (showCancelledMessage) {
      setExternalStatusMessage(null);
      setBookSearchError("Recherche annulée. Vous pouvez remplir les champs manuellement ci-dessous.");
    }
  };

  const runExternalFallback = async (opts: { isbn?: string | null; title?: string | null }) => {
    if (isEditMode) return;
    const cleanIsbn = (opts.isbn || "").replace(/[\s-]/g, "").trim();
    const cleanTitle = (opts.title || "").trim();
    if (!cleanIsbn && !cleanTitle) return;

    const queryKey = cleanIsbn || cleanTitle.toLowerCase();
    if (isSearchingExternal && lastExternalQueryRef.current === queryKey) {
      return;
    }

    externalAbortRef.current?.abort();
    const controller = new AbortController();
    externalAbortRef.current = controller;
    lastExternalQueryRef.current = queryKey;

    setShowSuggestions(false);
    setBookSearchError(null);
    setExternalStatusMessage(null);
    setIsSearchingExternal(true);

    try {
      const res = await api.post(
        "/books/external-lookup",
        {
          isbn: cleanIsbn || null,
          title: cleanTitle || null,
        },
        { signal: controller.signal }
      );

      if (controller.signal.aborted) return;

      const found = Boolean(res.data?.found);
      const meta = res.data?.metadata;
      const rawCovers: ExternalCoverCandidate[] = Array.isArray(res.data?.covers)
        ? res.data.covers
        : res.data?.best_cover_url
          ? [{ url: String(res.data.best_cover_url) }]
          : [];
      const seenUrls = new Set<string>();
      const validCovers = rawCovers.filter((c) => {
        const url = (c?.url || "").trim();
        if (!url || isPlaceholderCover(url) || seenUrls.has(url)) return false;
        seenUrls.add(url);
        return true;
      }).map((c) => ({
        url: c.url.trim(),
        width: c.width ?? null,
        height: c.height ?? null,
      }));

      if (found && meta) {
        // Ne jamais rattacher à `books` (impact uniquement `listings`)
        form.setValue("book_id", null);
        if (meta.isbn_13 || cleanIsbn) {
          form.setValue("isbn_13", meta.isbn_13 || cleanIsbn);
        }
        if (meta.title) {
          form.setValue("title", meta.title);
          setSelectedBookTitle(meta.title);
        }
        if (Array.isArray(meta.authors) && meta.authors.length > 0) {
          form.setValue("author", meta.authors.join(", "));
        }
        if (meta.publisher) {
          form.setValue("publisher", meta.publisher);
        }
        if (meta.description) {
          form.setValue("description", meta.description);
        }
        if (meta.language_id) {
          form.setValue("language_id", Number(meta.language_id));
        }
        const indicativePrice = toIntPrice(meta.indicative_price);
        if (indicativePrice !== null) {
          form.setValue("price", indicativePrice);
        }
        resetExternalCoverCandidates(validCovers);
        if (validCovers.length > 0) {
          const bestCoverUrl = validCovers[0].url;
          setCatalogCoverUrl(null);
          setCoverFile(null);
          setRemoveCover(false);
          replaceCoverPreview(bestCoverUrl);
          setCoverSourceUrl(bestCoverUrl);
        } else {
          setCatalogCoverUrl(null);
          setCoverFile(null);
          replaceCoverPreview(null);
          setCoverSourceUrl(null);
        }
        setExternalStatusMessage("Informations trouvées et pré-remplies automatiquement.");
      } else {
        resetExternalCoverCandidates();
        if (cleanIsbn) {
          form.setValue("isbn_13", cleanIsbn);
        }
        setBookSearchError("Aucun livre trouvé. Vous pouvez remplir les champs manuellement ci-dessous.");
      }
    } catch (err: unknown) {
      const e = err as { code?: string; name?: string };
      if (controller.signal.aborted || e?.code === "ERR_CANCELED" || e?.name === "CanceledError") {
        return;
      }
      resetExternalCoverCandidates();
      if (cleanIsbn) {
        form.setValue("isbn_13", cleanIsbn);
      }
      setBookSearchError("Aucun livre trouvé. Vous pouvez remplir les champs manuellement ci-dessous.");
    } finally {
      if (externalAbortRef.current === controller) {
        externalAbortRef.current = null;
        setIsSearchingExternal(false);
      }
    }
  };

  // Pourcentage de réduction
  const [discountPercent, setDiscountPercent] = useState<string>(() => {
    const pct = calcDiscountPercent(initialData?.price, initialData?.discount_price);
    const dp = toIntPrice(initialData?.discount_price);
    return pct > 0 && dp !== null && dp > 0 ? pct.toString() : "";
  });

  // Fetch reference data
  const { data: refData, isLoading: isLoadingRef } = useQuery<ReferenceData>({
    queryKey: ["reference-data"],
    staleTime: Infinity,
    queryFn: async () => {
      const res = await api.get("/reference-data");
      // Mappage de name à name_fr pour s'adapter au backend
      const formatCategories = (cats: RawCategory[]): CategoryNode[] => {
        return cats.map(c => {
          const nameFr = c.name || c.name_fr || "";
          return {
            id: c.id,
            name: nameFr,
            name_fr: nameFr,
            slug: c.slug || "",
            levels: c.levels || [],
            subjects: c.subjects || [],
            children: c.children ? formatCategories(c.children) : []
          };
        });
      };
      return {
        ...res.data,
        categories: formatCategories(res.data.categories || [])
      };
    }
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: buildListingDefaultValues(initialData, user?.profile?.profile_book_conditions),
  });

  // Source de vérité : catégorie sélectionnée observée via React Hook Form.
  const selectedCategoryId = useWatch({ control: form.control, name: "category_id" });

  // Initialisation unique : normalise niveau/matière et applique les valeurs initiales.
  const initKey = isEditMode && initialData?.id ? String(initialData.id) : "create";
  useEffect(() => {
    if (!refData) return;
    const initial = buildListingDefaultValues(initialData, user?.profile?.profile_book_conditions);
    const r = getCategoryRules(refData.categories, initial.category_id);
    if (r.category) {
      if (!r.levelApplicable) {
        initial.level_id = r.naLevel?.id ?? null;
      } else if (initial.level_id && !r.levels.some((l) => l.id === initial.level_id)) {
        initial.level_id = null;
      }
      if (!r.subjectApplicable) {
        initial.subject_id = r.naSubject?.id ?? null;
      } else if (initial.subject_id && !r.subjects.some((s) => s.id === initial.subject_id)) {
        initial.subject_id = null;
      }
    }
    form.reset(initial);
    // Dépend de refData (stable) et de initKey (id du listing) uniquement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refData, initKey]);

  // --- Règles dérivées de la catégorie sélectionnée (aucun effet de bord) ---
  const selectedCategoryPath = useMemo(
    () => getCategoryPath(refData?.categories, selectedCategoryId),
    [refData, selectedCategoryId]
  );
  const rules = useMemo(
    () => getCategoryRules(refData?.categories, selectedCategoryId),
    [refData, selectedCategoryId]
  );

  // Vérifier si la catégorie appartient à la filière Scolaire ou Universitaire
  const isScolaireOrUniv = useMemo(() => {
    const root = selectedCategoryPath[0];
    if (!root) return true;
    const name = (root.name_fr || root.name || root.slug || "").toLowerCase();
    return name.includes("scolaire") || name.includes("universitaire");
  }, [selectedCategoryPath]);

  const globalNaLevel = useMemo(() => {
    const levelsArray = Array.isArray(refData?.levels) ? refData.levels : [];
    return levelsArray.find((l) => l.code === "NON_APPLICABLE") || rules.naLevel;
  }, [refData, rules.naLevel]);

  const globalNaSubject = useMemo(() => {
    const catsArray = Array.isArray(refData?.categories) ? refData.categories : [];
    return catsArray.flatMap(c => c.subjects || []).find(s => s.code === "NON_APPLICABLE") || rules.naSubject;
  }, [refData, rules.naSubject]);

  const allowedLevels = rules.levels;
  const allowedSubjects = rules.subjects;
  const naLevel = globalNaLevel || rules.naLevel;
  const naSubject = globalNaSubject || rules.naSubject;
  const levelIsNA = !rules.levelApplicable || !isScolaireOrUniv;
  const subjectIsNA = !rules.subjectApplicable || !isScolaireOrUniv;
  const levelOptions = levelIsNA ? (naLevel ? [naLevel] : []) : allowedLevels;
  const subjectOptions = subjectIsNA ? (naSubject ? [naSubject] : []) : allowedSubjects;

  // Parent immédiat de la catégorie feuille (pour la validation backend)
  const parentCategoryId = selectedCategoryPath[selectedCategoryPath.length - 2]?.id;

  // Handler explicite : met à jour la catégorie ET réconcilie niveau/matière.
  const handleCategoryChange = (newCategoryId: number | "") => {
    const val = typeof newCategoryId === "number" && newCategoryId > 0 ? newCategoryId : undefined;
    const current = form.getValues();
    let nextLevel = current.level_id ?? null;
    let nextSubject = current.subject_id ?? null;

    if (val !== undefined) {
      const r = getCategoryRules(refData?.categories, val);
      const catPath = getCategoryPath(refData?.categories, val);
      const root = catPath[0];
      const isScolOrUniv = root && (
        (root.name_fr || root.name || root.slug || "").toLowerCase().includes("scolaire") ||
        (root.name_fr || root.name || root.slug || "").toLowerCase().includes("universitaire")
      );

      const levelsArray = Array.isArray(refData?.levels) ? refData.levels : [];
      const catsArray = Array.isArray(refData?.categories) ? refData.categories : [];
      const resolvedNaLevel = levelsArray.find((l) => l.code === "NON_APPLICABLE") || r.naLevel;
      const resolvedNaSubject = catsArray.flatMap(c => c.subjects || []).find(s => s.code === "NON_APPLICABLE") || r.naSubject;

      if (!r.levelApplicable || !isScolOrUniv) {
        nextLevel = resolvedNaLevel?.id ?? r.naLevel?.id ?? null;
      } else if (nextLevel && !r.levels.some((l) => l.id === nextLevel)) {
        nextLevel = null;
      }

      if (!r.subjectApplicable || !isScolOrUniv) {
        nextSubject = resolvedNaSubject?.id ?? r.naSubject?.id ?? null;
      } else if (nextSubject && !r.subjects.some((s) => s.id === nextSubject)) {
        nextSubject = null;
      }
    } else {
      nextLevel = null;
      nextSubject = null;
    }

    form.setValue("category_id", val as number, { shouldDirty: true, shouldValidate: true });
    form.setValue("level_id", nextLevel, { shouldDirty: true });
    form.setValue("subject_id", nextSubject, { shouldDirty: true });
  };

  // Autocomplétion
  useEffect(() => {
    const term = bookSearchQuery.trim();
    const delay = setTimeout(async () => {
      // Réinitialisation dans le timer : évite un setState synchrone dans l'effet.
      if (term.length < 2 || (selectedBookTitle !== null && term === selectedBookTitle.trim())) {
        setBookSuggestions([]);
        setSuggestionsQuery("");
        setShowSuggestions(false);
        return;
      }
      try {
        const res = await api.get(`/books/autocomplete?q=${encodeURIComponent(term)}`);
        const items: BookSearchItem[] = Array.isArray(res.data) ? res.data : [];
        setBookSuggestions(items);
        setSuggestionsQuery(term);
        setShowSuggestions(items.length > 0);
        if (items.length === 0 && isCompleteIsbnInput(term)) {
          if (!isEditMode) {
            const targetIsbn = isbnQuery(term) || term.replace(/[\s-]/g, "");
            if (lastExternalQueryRef.current !== targetIsbn) {
              void runExternalFallback({ isbn: targetIsbn });
            }
          } else {
            setBookSearchError("Aucun livre trouvé dans notre catalogue pour cet ISBN. Vous pouvez remplir les champs manuellement ci-dessous.");
          }
        } else if (items.length > 0) {
          setBookSearchError(null);
          setExternalStatusMessage(null);
        }
      } catch (err: unknown) {
        console.error(err);
        if (getApiErrorStatus(err) === 429) {
          setBookSearchError("Trop de recherches rapides. Veuillez patienter quelques secondes puis réessayer.");
        }
      }
    }, 300);
    return () => clearTimeout(delay);
  }, [bookSearchQuery, selectedBookTitle]);

  // Récupérer les détails d'un livre (sélection depuis l'autocomplétion ou recherche forcée)
  const fetchBookDetails = async (identifier: string | number) => {
    if (!identifier) return;
    cancelExternalSearch(false);
    setExternalStatusMessage(null);
    setIsSearchingBooks(true);
    setBookSearchError(null);
    setShowSuggestions(false);
    try {
      const res = await api.get(`/books/${encodeURIComponent(identifier)}`);
      const book = res.data.book;
      if (book) {
        // Affiche le titre du livre retenu dans le champ de recherche et
        // neutralise l'autocomplétion sur ce terme (voir selectedBookTitle).
        const resolvedTitle = book.title || "";
        resetExternalCoverCandidates();
        setSelectedBookTitle(resolvedTitle);
        setBookSearchQuery(resolvedTitle);
        form.setValue("book_id", book.id);
        form.setValue("title", resolvedTitle);
        const foundIsbn = book.isbn_13 || book.isbn_10 || "";
        form.setValue("isbn_13", foundIsbn);
        if (Array.isArray(book.authors) && book.authors.length) {
          form.setValue("author", book.authors.join(", "));
        }
        if (book.publisher) form.setValue("publisher", book.publisher);
        if (book.description) form.setValue("description", book.description);
        const indicativePrice = toIntPrice(book.indicative_price);
        if (indicativePrice !== null) {
          form.setValue("price", indicativePrice);
        }
        const catId = book.default_category_id || book.category_id;
        if (catId) {
          handleCategoryChange(catId);
        }
        if (book.language_id) form.setValue("language_id", book.language_id);

        const path = getCategoryPath(refData?.categories, catId);
        const root = path[0];
        const isScolOrUniv = root && (
          (root.name_fr || root.name || root.slug || "").toLowerCase().includes("scolaire") ||
          (root.name_fr || root.name || root.slug || "").toLowerCase().includes("universitaire")
        );

        if (isScolOrUniv) {
          const catRules = getCategoryRules(refData?.categories, catId);
          const candidateLevel = toOptionalInt(book.default_level_id ?? book.level_id);
          if (candidateLevel !== null && catRules.levels.some((l) => l.id === candidateLevel)) {
            form.setValue("level_id", candidateLevel);
          }
          const candidateSubject = toOptionalInt(book.default_subject_id ?? book.subject_id);
          if (candidateSubject !== null && catRules.subjects.some((s) => s.id === candidateSubject)) {
            form.setValue("subject_id", candidateSubject);
          }
        }

        const resolvedBookCover = book.cover_thumbnail_url || book.cover_url || null;
        if (resolvedBookCover && !isPlaceholderCover(resolvedBookCover)) {
          if (book.cover_path) {
            // Si une photo importée existe déjà (fichier local ou ancienne cover utilisateur),
            // la basculer en 2e position dans la galerie au lieu de l'écraser.
            if (coverFile) {
              const movedFile = coverFile;
              const movedItem: NewGalleryItem = {
                id: `${Date.now()}-moved-${Math.random().toString(36).slice(2, 8)}`,
                file: movedFile,
                previewUrl: URL.createObjectURL(movedFile),
              };
              setNewGalleryItems((prev) => [movedItem, ...prev]);
            } else if (
              isEditMode &&
              !removeCover &&
              !promotedCoverUrl &&
              isUserUploadPath(initialData?.cover_path) &&
              initialData?.cover_url &&
              !isPlaceholderCover(initialData.cover_url) &&
              !existingGallery.some((img) => img.path === initialData.cover_path)
            ) {
              setPromotedCoverUrl(initialData.cover_url);
            }
            setCatalogCoverUrl(resolvedBookCover);
          } else {
            setCatalogCoverUrl(null);
          }
          setCoverFile(null);
          replaceCoverPreview(resolvedBookCover);
          setCoverSourceUrl(resolvedBookCover);
        }
      }
    } catch (err: unknown) {
      const status = getApiErrorStatus(err);
      const idStr = String(identifier).trim();
      const cleanedDigits = idStr.replace(/[\s-]/g, "");
      const looksLikeIsbn = Boolean(isbnQuery(idStr) || /^\d{10,13}$/.test(cleanedDigits));
      if (!isEditMode && status === 404 && looksLikeIsbn) {
        void runExternalFallback({ isbn: isbnQuery(idStr) || cleanedDigits });
      } else {
        setBookSearchError(getBookLookupErrorMessage(err));
      }
    } finally {
      setIsSearchingBooks(false);
    }
  };

  const handleManualSearch = async () => {
    const term = bookSearchQuery.trim();
    if (!term) return;

    // Évite de relancer /books/{titre} en 404 si l'utilisateur appuie sur Entrée
    // alors que le champ affiche déjà le titre du livre sélectionné.
    if (selectedBookTitle !== null && term === selectedBookTitle.trim()) {
      return;
    }

    const normalizedIsbn = isbnQuery(term);
    const cleanedDigits = term.replace(/[\s-]/g, "");
    if (normalizedIsbn || /^\d{1,13}$/.test(cleanedDigits)) {
      await fetchBookDetails(normalizedIsbn || cleanedDigits);
      return;
    }

    setIsSearchingBooks(true);
    setBookSearchError(null);
    try {
      const res = await api.get(`/books/autocomplete?q=${encodeURIComponent(term)}`);
      const items: BookSearchItem[] = Array.isArray(res.data) ? res.data : [];
      if (items.length === 1 && items[0]?.id) {
        await fetchBookDetails(items[0].id);
      } else if (items.length > 1) {
        setBookSuggestions(items);
        setShowSuggestions(true);
      } else {
        if (!isEditMode) {
          void runExternalFallback({ title: term });
        } else {
          setBookSearchError("Aucun livre trouvé. Vous pouvez remplir les champs manuellement ci-dessous.");
        }
      }
    } catch (err: unknown) {
      setBookSearchError(getBookLookupErrorMessage(err));
    } finally {
      setIsSearchingBooks(false);
    }
  };

  // Pré-remplissage depuis la fiche livre (?book={id}, bouton « Je veux vendre
  // ce livre ») : attend le référentiel (catégories) pour résoudre les règles
  // niveau/matière, puis charge les infos du livre. L'appel est différé d'un
  // tick : fetchBookDetails met à jour l'état (loader) et la règle
  // react-hooks/set-state-in-effect interdit un setState synchrone dans un effet.
  useEffect(() => {
    if (!prefillBookIdentifier || isEditMode || isLoadingRef || !refData) return;
    const t = setTimeout(() => fetchBookDetails(prefillBookIdentifier), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillBookIdentifier, isEditMode, isLoadingRef, refData]);

  const imageLimits = refData?.pricing?.max_listing_images ?? {
    free: 2,
    pro: 5,
    premium: 10,
  };
  const isPromoProFree = Boolean(refData?.pricing?.promo_pro_free);
  const basePlan = user?.profile?.subscription_type ?? "free";
  const effectivePlan = user?.is_admin
    ? "premium"
    : isPromoProFree && basePlan === "free"
      ? "pro"
      : basePlan;
  const maxImages =
    effectivePlan === "premium"
      ? imageLimits.premium
      : effectivePlan === "pro"
        ? imageLimits.pro
        : imageLimits.free;

  const hasPrimaryCover = Boolean(coverPreview) && !isPlaceholderCover(coverPreview);
  const totalImagesCount =
    (hasPrimaryCover ? 1 : 0) +
    (promotedCoverUrl ? 1 : 0) +
    existingGallery.length +
    newGalleryItems.length;
  const remainingImageSlots = Math.max(0, maxImages - totalImagesCount);

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFileInputKey((k) => k + 1);
    if (!file) return;
    if (!isAcceptedImageFile(file)) {
      setGalleryNotice("Format non pris en charge. Utilisez JPG, PNG ou WEBP.");
      return;
    }

    setGalleryNotice(null);
    setIsCompressingImages(true);
    try {
      const compressed = await compressImageFile(file, { maxDimension: 1200, quality: 0.82 });
      setCoverFile(compressed);
      setCoverSourceUrl(null);
      setRemoveCover(false);
      replaceCoverPreview(URL.createObjectURL(compressed), true);
    } finally {
      setIsCompressingImages(false);
    }
  };

  const handleRemovePrimaryCover = () => {
    if (catalogCoverUrl) return;
    setGalleryNotice(null);
    setCoverFile(null);
    setCoverSourceUrl(null);
    replaceCoverPreview(null);
    if (isEditMode && initialData?.cover_path) {
      setRemoveCover(true);
    }
  };

  const handleGalleryAdd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files ?? []);
    setGalleryInputKey((k) => k + 1);
    if (rawFiles.length === 0) return;

    const validFiles = rawFiles.filter(isAcceptedImageFile);
    if (validFiles.length === 0) {
      setGalleryNotice("Format non pris en charge. Utilisez JPG, PNG ou WEBP.");
      return;
    }

    if (remainingImageSlots <= 0) {
      setGalleryNotice(
        effectivePlan === "premium"
          ? `Limite atteinte (${maxImages} images max par annonce).`
          : `Limite atteinte (${maxImages} images max). Passez en Premium pour envoyer jusqu'à ${imageLimits.premium} images.`
      );
      return;
    }

    const acceptedFiles = validFiles.slice(0, remainingImageSlots);
    const ignoredCount = validFiles.length - acceptedFiles.length;
    setGalleryNotice(
      ignoredCount > 0
        ? effectivePlan === "premium"
          ? `Limite atteinte (${maxImages} images max) : ${acceptedFiles.length} photo(s) ajoutée(s), ${ignoredCount} ignorée(s).`
          : `Limite atteinte (${maxImages} images max) : ${acceptedFiles.length} photo(s) ajoutée(s), ${ignoredCount} ignorée(s). Passez en Premium pour ${imageLimits.premium} images.`
        : null
    );

    setIsCompressingImages(true);
    try {
      const compressedFiles: File[] = [];
      for (const file of acceptedFiles) {
        compressedFiles.push(await compressImageFile(file, { maxDimension: 1200, quality: 0.82 }));
      }

      let queue = compressedFiles;
      // Sans couverture principale ni livre catalogue, la 1re photo devient la couverture #1.
      if (!hasPrimaryCover && !catalogCoverUrl && queue.length > 0) {
        const [first, ...rest] = queue;
        setCoverFile(first);
        setCoverSourceUrl(null);
        setRemoveCover(false);
        replaceCoverPreview(URL.createObjectURL(first), true);
        queue = rest;
      }

      if (queue.length > 0) {
        const added: NewGalleryItem[] = queue.map((file, idx) => ({
          id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl: URL.createObjectURL(file),
        }));
        setNewGalleryItems((prev) => [...prev, ...added]);
      }
    } finally {
      setIsCompressingImages(false);
    }
  };

  const handleRemovePromotedCover = () => {
    setGalleryNotice(null);
    setPromotedCoverUrl(null);
    if (isEditMode && isUserUploadPath(initialData?.cover_path)) {
      setRemoveCover(true);
    }
  };

  const handleRemoveExistingGalleryImage = (id: number) => {
    setGalleryNotice(null);
    setExistingGallery((prev) => prev.filter((img) => img.id !== id));
    setRemovedImageIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleRemoveNewGalleryImage = (id: string) => {
    setGalleryNotice(null);
    setNewGalleryItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  // Calcul automatique du prix réduit via pourcentage (entier MAD)
  const handleDiscountPercentChange = (val: string) => {
    setDiscountPercent(val);
    const pct = parseFloat(val);
    const p = toIntPrice(form.getValues("price"));
    if (!isNaN(pct) && pct > 0 && p && p > 0) {
      const discount = Math.round(p * (1 - pct / 100));
      form.setValue("discount_price", discount >= p ? p - 1 : Math.max(0, discount));
    } else {
      form.setValue("discount_price", null);
    }
  };

  // Calcul automatique du pourcentage quand le prix réduit est saisi manuellement
  const handleDiscountPriceChange = (val: number | null) => {
    if (val === null || isNaN(val) || val < 0) {
      setDiscountPercent("");
      return;
    }
    const p = toIntPrice(form.getValues("price"));
    if (p && p > 0) {
      if (val === 0) {
        setDiscountPercent("");
      } else {
        const pct = Math.round((1 - val / p) * 100);
        setDiscountPercent(Math.min(99, Math.max(0, pct)).toString());
      }
    }
  };

  const handlePriceChange = (val: number) => {
    const cleanPrice = Number.isFinite(val) ? Math.round(val) : NaN;
    const pct = parseFloat(discountPercent);
    if (!isNaN(pct) && pct > 0 && Number.isFinite(cleanPrice) && cleanPrice > 0) {
      const discount = Math.round(cleanPrice * (1 - pct / 100));
      form.setValue("discount_price", discount >= cleanPrice ? cleanPrice - 1 : Math.max(0, discount));
    }
  };

  const resetForNextListing = () => {
    cancelExternalSearch(false);
    lastExternalQueryRef.current = null;
    setExternalStatusMessage(null);
    resetExternalCoverCandidates();
    setCatalogCoverUrl(null);
    setPromotedCoverUrl(null);
    setCoverFile(null);
    replaceCoverPreview(null);
    setCoverSourceUrl(null);
    setRemoveCover(false);
    setExistingGallery([]);
    setRemovedImageIds([]);
    newGalleryRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setNewGalleryItems([]);
    setGalleryNotice(null);
    setFileInputKey((k) => k + 1);
    setGalleryInputKey((k) => k + 1);
    setBookSearchQuery("");
    setSelectedBookTitle(null);
    setBookSuggestions([]);
    setSuggestionsQuery("");
    setShowSuggestions(false);
    setBookSearchError(null);
    setDiscountPercent("");
    form.reset(buildListingDefaultValues(undefined, user?.profile?.profile_book_conditions));
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const scrollToField = (fieldName: string) => {
    if (typeof document === "undefined") return;
    const selector =
      fieldName === "gallery_images"
        ? "[data-field='gallery_images']"
        : `[name="${fieldName}"], [data-field="${fieldName}"]`;
    const el = document.querySelector<HTMLElement>(selector);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof el.focus === "function" && ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) {
        el.focus({ preventScroll: true });
      }
    }
  };

  const onInvalid = (errors: Partial<Record<keyof FormValues, { message?: string }>>) => {
    const keys = Object.keys(errors) as (keyof FormValues)[];
    if (keys.length === 0) return;
    const firstKey = keys[0];
    const firstMessage = errors[firstKey]?.message || "Veuillez corriger les champs indiqués en rouge.";
    scrollToField(firstKey);
    if (onError) onError(firstMessage);
  };

  const submitListing = async (values: FormValues, action: "exit" | "add_another" = "exit") => {
    try {
      setSubmitMode(action);
      setGalleryNotice(null);

      const formData = new FormData();
      Object.keys(values).forEach(key => {
        const val = values[key as keyof FormValues];
        if (val !== null && val !== undefined && val !== "") {
          formData.append(key, val.toString());
        }
      });

      // La catégorie parente pour la validation de la sous-catégorie côté serveur
      if (typeof parentCategoryId === "number") {
        formData.append("parent_category_id", parentCategoryId.toString());
      }

      if (coverFile) {
        formData.append("cover_image", coverFile);
      } else if (removeCover) {
        formData.append("remove_cover", "1");
      } else if (coverSourceUrl) {
        formData.append("cover_source_url", coverSourceUrl);
      }

      newGalleryItems.forEach((item) => {
        formData.append("gallery_images[]", item.file);
      });

      removedImageIds.forEach((id) => {
        formData.append("remove_image_ids[]", id.toString());
      });
      
      if (updateEndpoint) {
        // Soumission sur un endpoint dédié (ex. /admin/listings/{id}) : la
        // route est déclarée en POST, pas de surcharge de méthode nécessaire.
        await api.post(updateEndpoint, formData, {
          headers: { "Content-Type": "multipart/form-data" }
        });
      } else if (isEditMode && initialData?.id) {
        formData.append("_method", "PUT"); // Fake PUT for file upload
        await api.post(`/dashboard/listings/${initialData.id}`, formData, {
          headers: { "Content-Type": "multipart/form-data" }
        });
      } else {
        await api.post(`/dashboard/listings`, formData, {
          headers: { "Content-Type": "multipart/form-data" }
        });
      }

      if (action === "add_another") {
        resetForNextListing();
      }
      onSubmitSuccess(action);
    } catch (err: unknown) {
      console.error(err);
      const fieldErrors = getApiFieldErrors(err);
      const errorEntries = Object.entries(fieldErrors);
      let firstScrollTarget: string | null = null;

      for (const [rawKey, messages] of errorEntries) {
        const msg = Array.isArray(messages) ? messages[0] : undefined;
        if (!msg) continue;

        if (rawKey === "gallery_images" || rawKey.startsWith("gallery_images.")) {
          setGalleryNotice(msg);
          if (!firstScrollTarget) firstScrollTarget = "gallery_images";
          continue;
        }

        if (FORM_FIELD_KEYS.has(rawKey as keyof FormValues)) {
          form.setError(rawKey as keyof FormValues, { type: "server", message: msg });
          if (!firstScrollTarget) firstScrollTarget = rawKey;
        }
      }

      if (firstScrollTarget) {
        scrollToField(firstScrollTarget);
      }

      if (onError) onError(getSubmitErrorMessage(err));
    } finally {
      setSubmitMode(null);
    }
  };

  const onSubmit = (values: FormValues) => submitListing(values, "exit");

  if (isLoadingRef) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="animate-spin h-8 w-8 text-violet-600" />
        <span className="ml-2 text-slate-600 font-medium">Chargement des données...</span>
      </div>
    );
  }

  // Listes dérivées de la hiérarchie pour les dropdowns (chemin de la catégorie sélectionnée)
  const l1Categories = Array.isArray(refData?.categories) ? refData.categories : [];
  const l2Categories = selectedCategoryPath[0]?.children || [];
  const l3Categories = selectedCategoryPath[1]?.children || [];

  return (
    <div className="mx-auto max-w-5xl">
      {user?.profile?.subscription_type === 'free' && (
        <div className="mb-6 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 p-4 shadow-lg shadow-orange-500/20 flex flex-col sm:flex-row items-center justify-between gap-4 border border-orange-400/50 animate-in fade-in zoom-in duration-500 relative z-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 backdrop-blur-sm rounded-lg text-white shadow-inner">
              <ShieldAlert className="w-6 h-6 drop-shadow-sm" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-white drop-shadow-sm uppercase tracking-tight">Vendez sans limites avec Pro !</h3>
              <p className="text-xs sm:text-sm font-medium text-white/95 mt-0.5">Le compte gratuit est limité à {refData?.pricing?.max_free_listings ?? 25} annonces. Passez en Pro pour des annonces illimitées.</p>
            </div>
          </div>
          <Link href="/tarification" target="_blank" className="whitespace-nowrap px-4 py-2 bg-white text-orange-600 text-xs sm:text-sm font-black uppercase tracking-wider rounded-lg hover:bg-orange-50 hover:scale-105 transition-all shadow-md active:scale-95">
            Découvrir
          </Link>
        </div>
      )}

      {/* Box de recherche globale au-dessus du formulaire */}
      <div className="mb-6 rounded-xl border-2 border-[#6D28D9]/20 bg-violet-50/50 p-4 sm:p-5 shadow-sm relative z-50">
          <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-full bg-violet-100 flex items-center justify-center text-[#6D28D9]">
                  <Search className="w-4 h-4" />
              </div>
              <div>
                  <h3 className="font-bold text-slate-800 text-lg sm:text-xl">Quel livre souhaitez-vous vendre ? (Titre ou ISBN)</h3>
                  <p className="text-sm font-medium text-slate-500 mt-0.5">On s&apos;occupe du reste ✨</p>
              </div>
          </div>
          <div className="relative flex items-center w-full z-50">
              <input
                  type="text"
                  value={bookSearchQuery}
                  onChange={(e) => {
                    setBookSearchQuery(e.target.value);
                    lastExternalQueryRef.current = null;
                    if (bookSearchError) setBookSearchError(null);
                    if (externalStatusMessage) setExternalStatusMessage(null);
                  }}
                  onFocus={() => {
                    if (bookSuggestions.length > 0 && suggestionsQuery === bookSearchQuery.trim()) {
                      setShowSuggestions(true);
                    }
                  }}
                  onKeyDown={(e) => {
                      if (e.key === "Enter") {
                          e.preventDefault();
                          const term = bookSearchQuery.trim();
                          const normalizedIsbn = isbnQuery(term);
                          const cleanedDigits = term.replace(/[\s-]/g, "");
                          const isIsbnInput = Boolean(normalizedIsbn) || /^\d{10,13}$/.test(cleanedDigits);

                          if (isIsbnInput) {
                              const targetIsbn = normalizedIsbn || cleanedDigits;
                              const exactSuggestion = bookSuggestions.find((b) => b.isbn_13 === targetIsbn);
                              if (exactSuggestion) {
                                  fetchBookDetails(exactSuggestion.id);
                              } else {
                                  handleManualSearch();
                              }
                              return;
                          }

                          // Entrée = sélectionner la première suggestion uniquement si elle correspond
                          // à la saisie actuelle ; sinon recherche manuelle.
                          if (showSuggestions && bookSuggestions.length > 0 && suggestionsQuery === term) {
                              fetchBookDetails(bookSuggestions[0].id);
                          } else {
                              handleManualSearch();
                          }
                      }
                  }}
                  placeholder="Tapez le titre, l'auteur ou l'ISBN..."
                  className="h-12 w-full rounded-lg border border-violet-200 bg-white pl-4 pr-12 text-sm shadow-sm focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/20"
              />
              <div className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6D28D9]">
                {isSearchingBooks ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
              </div>
          </div>
          
          {/* Dropdown suggestions */}
          {showSuggestions && bookSuggestions.length > 0 && (
            <div className="absolute left-4 right-4 mt-2 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-72 overflow-y-auto">
              <ul className="py-2">
                {bookSuggestions.map((book) => (
                  <li 
                    key={book.id} 
                    onClick={() => fetchBookDetails(book.id)}
                    className="px-4 py-3 hover:bg-slate-50 cursor-pointer flex items-center gap-4 transition-colors border-b border-slate-50 last:border-0"
                  >
                    <div className="w-12 h-16 bg-slate-100 rounded flex items-center justify-center shrink-0 overflow-hidden relative border border-slate-200/60 shadow-sm">
                      {book.cover_url ? (
                        <SmartCoverImage src={book.cover_url} alt="" className="object-cover" sizes="48px" />
                      ) : (
                        <span className="text-[9px] text-slate-400 text-center leading-tight">Sans couv.</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold text-slate-900 truncate">{book.title}</p>
                      {book.authors && <p className="text-xs text-slate-500 font-medium truncate mt-0.5">{book.authors}</p>}
                      {book.isbn_13 && <p className="text-[11px] text-slate-400 font-mono mt-1 tracking-wider">{book.isbn_13}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* Click outside pour fermer */}
          {showSuggestions && bookSuggestions.length > 0 && (
            <div className="fixed inset-0 z-40" onClick={() => setShowSuggestions(false)} />
          )}

          {isSearchingExternal && (
              <div className="mt-3 rounded-lg border border-violet-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 relative z-30 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                  <div className="flex items-center gap-2.5">
                      <Loader2 className="w-4 h-4 animate-spin text-[#6D28D9] shrink-0" />
                      <span>Aucun livre trouvé dans la base de données, la recherche sur le net est lancée.</span>
                  </div>
                  <button
                      type="button"
                      onClick={() => cancelExternalSearch(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                      <X className="w-3.5 h-3.5" />
                      Arrêter
                  </button>
              </div>
          )}

          {externalStatusMessage && !isSearchingExternal && (
              <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 relative z-30 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {externalStatusMessage}
              </div>
          )}

          {bookSearchError && !isSearchingExternal && (
              <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 relative z-30 flex items-center gap-2">
                  <Search className="w-4 h-4 shrink-0" />
                  {bookSearchError}
              </div>
          )}
      </div>

      {/* Formulaire d'annonce */}
      <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 relative z-10">

        {/* 1. BLOC ISBN & TITRE (Sur mobile en 1er, sur desktop en haut à droite) */}
        <div className="order-1 lg:order-2 lg:col-span-8">
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
                {/* ISBN */}
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">
                        ISBN <span className="text-xs text-slate-400 font-normal ml-1">(Optionnel)</span>
                    </label>
                    <input type="text" {...form.register("isbn_13")}
                           placeholder="Ex: 9781234567890"
                           aria-invalid={Boolean(form.formState.errors.isbn_13)}
                           className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.isbn_13))}`} />
                    {form.formState.errors.isbn_13 && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.isbn_13.message}</p>}
                </div>

                {/* Titre */}
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">
                        Titre <span className="text-red-500">*</span>
                    </label>
                    <input type="text" {...form.register("title")}
                           aria-invalid={Boolean(form.formState.errors.title)}
                           className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.title))}`} />
                    {form.formState.errors.title && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.title.message}</p>}
                </div>
            </div>
        </div>

        {/* 2. BLOC COUVERTURE & GALERIE (Sur mobile en 2e compact, sur desktop à gauche en sticky) */}
        <div className="order-2 lg:order-1 lg:col-span-4 lg:row-span-2 lg:self-start">
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm lg:sticky lg:top-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-700">Photos</h2>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        totalImagesCount >= maxImages
                            ? "bg-amber-100 text-amber-800"
                            : "bg-violet-50 text-[#6D28D9]"
                    }`}>
                        {totalImagesCount}/{maxImages}
                    </span>
                </div>

                {/* Image principale (#1) */}
                <div className="flex flex-row lg:flex-col gap-4 items-center sm:items-start">
                    <div className="relative w-28 h-36 sm:w-36 sm:h-48 lg:w-full lg:h-auto lg:pb-[135%] rounded-lg overflow-hidden bg-slate-50 border border-slate-200 shrink-0">
                        {catalogCoverUrl && (
                            <span className="absolute left-2 top-2 z-10 rounded-md bg-[#1a0a40]/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-xs">
                                Catalogue
                            </span>
                        )}
                        {coverPreview && !catalogCoverUrl && (
                            <button
                                type="button"
                                onClick={handleRemovePrimaryCover}
                                title="Supprimer la photo principale"
                                aria-label="Supprimer la photo principale"
                                className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600 transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                        {coverPreview ? (
                            <img src={coverPreview}
                                 alt="Aperçu"
                                 onError={() => {
                                   if (!coverFile && !catalogCoverUrl && coverPreview) {
                                     markExternalCoverFailed(coverPreview);
                                   }
                                 }}
                                 className="absolute inset-0 h-full w-full object-contain p-2 lg:p-4" />
                        ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                                <svg className="w-8 h-8 lg:w-12 lg:h-12 mb-1 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                                </svg>
                                <span className="text-[10px] lg:text-xs">Pas de couverture</span>
                            </div>
                        )}
                    </div>

                    {catalogCoverUrl ? (
                        <p className="flex-1 text-xs text-slate-500 leading-relaxed">
                            Couverture officielle du catalogue conservée en photo principale. Ajoutez ci-dessous vos photos réelles ou celles d&apos;un pack.
                        </p>
                    ) : (
                        <div className="flex-1 w-full">
                            <label className="block">
                                <span className="mb-1 block text-xs font-medium text-slate-600">
                                    {coverPreview ? "Changer la photo principale" : "Importer la photo principale"}
                                </span>
                                <input
                                    key={fileInputKey}
                                    type="file"
                                    accept=".jpg,.jpeg,.png,.webp,image/*"
                                    disabled={isCompressingImages}
                                    onChange={handleImageChange}
                                    className="block w-full text-xs text-slate-500
                                           file:mr-3 file:py-2 file:px-3
                                           file:rounded-lg file:border-0
                                           file:text-xs file:font-semibold
                                           file:bg-violet-50 file:text-violet-700
                                           hover:file:bg-violet-100 cursor-pointer disabled:opacity-50"
                                />
                                <p className="mt-1 text-[11px] sm:text-xs text-slate-400">Compression automatique avant envoi (WebP).</p>
                            </label>
                        </div>
                    )}
                </div>

                {/* Choix de couverture quand le livre n'est pas dans la base */}
                {!catalogCoverUrl &&
                    (visibleExternalCovers.length > 1 || (!coverPreview && visibleExternalCovers.length >= 1)) && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-700">
                                Autres couvertures trouvées ({visibleExternalCovers.length})
                            </span>
                            <span className="text-[10px] text-slate-400">Cliquez pour choisir</span>
                        </div>
                        <div className="grid grid-cols-4 lg:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-0.5">
                            {visibleExternalCovers.map((cand) => {
                                const isSelected = !coverFile && coverPreview === cand.url;
                                return (
                                    <button
                                        key={cand.url}
                                        type="button"
                                        onClick={() => handleSelectExternalCover(cand.url)}
                                        className={`group relative rounded-lg border p-1 transition-all cursor-pointer ${
                                            isSelected
                                                ? "border-[#6D28D9] ring-2 ring-[#6D28D9]/20 bg-violet-50/40"
                                                : "border-slate-200 hover:border-[#6D28D9]"
                                        }`}
                                        title={cand.width && cand.height ? `${cand.width}×${cand.height} px` : "Choisir cette couverture"}
                                    >
                                        <div className="aspect-[3/4] w-full rounded bg-white overflow-hidden flex items-center justify-center">
                                            <img
                                                src={cand.url}
                                                alt="Couverture proposée"
                                                onError={() => markExternalCoverFailed(cand.url)}
                                                className="h-full w-full object-contain"
                                            />
                                        </div>
                                        {cand.width && cand.height && (
                                            <div className="mt-1 text-[9px] font-semibold text-slate-500 text-center truncate">
                                                {cand.width}×{cand.height}
                                            </div>
                                        )}
                                        {isSelected && (
                                            <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#6D28D9] text-white shadow-xs">
                                                <Check className="w-2.5 h-2.5" />
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Photos supplémentaires */}
                <div data-field="gallery_images" className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">Photos supplémentaires</span>
                        {remainingImageSlots > 0 && (
                            <span className="text-[11px] text-slate-400">
                                {remainingImageSlots} restante{remainingImageSlots > 1 ? "s" : ""}
                            </span>
                        )}
                    </div>

                    <div className="grid grid-cols-4 lg:grid-cols-3 gap-2">
                        {promotedCoverUrl && (
                            <div className="relative aspect-[3/4] rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                                <img src={promotedCoverUrl} alt="" className="h-full w-full object-cover" />
                                <button
                                    type="button"
                                    onClick={handleRemovePromotedCover}
                                    title="Supprimer cette photo"
                                    aria-label="Supprimer cette photo"
                                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600 transition-colors cursor-pointer"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            </div>
                        )}

                        {existingGallery.map((img) => (
                            <div key={`existing-${img.id}`} className="relative aspect-[3/4] rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                                <img src={img.url} alt="" className="h-full w-full object-cover" />
                                <button
                                    type="button"
                                    onClick={() => handleRemoveExistingGalleryImage(img.id)}
                                    title="Supprimer cette photo"
                                    aria-label="Supprimer cette photo"
                                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600 transition-colors cursor-pointer"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            </div>
                        ))}

                        {newGalleryItems.map((item) => (
                            <div key={item.id} className="relative aspect-[3/4] rounded-lg overflow-hidden border border-violet-200 bg-violet-50">
                                <img src={item.previewUrl} alt="" className="h-full w-full object-cover" />
                                <span className="absolute left-1 bottom-1 rounded bg-violet-700/90 px-1 py-0.5 text-[8px] font-bold uppercase text-white">
                                    Nouveau
                                </span>
                                <button
                                    type="button"
                                    onClick={() => handleRemoveNewGalleryImage(item.id)}
                                    title="Retirer cette photo"
                                    aria-label="Retirer cette photo"
                                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600 transition-colors cursor-pointer"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            </div>
                        ))}

                        {remainingImageSlots > 0 && (
                            <label className={`aspect-[3/4] rounded-lg border-2 border-dashed border-violet-200 bg-violet-50/40 hover:bg-violet-50 hover:border-[#6D28D9]/50 transition-colors flex flex-col items-center justify-center gap-1 text-[#6D28D9] cursor-pointer ${isCompressingImages ? "opacity-60 pointer-events-none" : ""}`}>
                                {isCompressingImages ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <ImagePlus className="w-4 h-4" />
                                )}
                                <span className="text-[10px] font-semibold text-center leading-tight px-1">
                                    {isCompressingImages ? "Compression..." : "Ajouter"}
                                </span>
                                <input
                                    key={galleryInputKey}
                                    type="file"
                                    multiple
                                    accept=".jpg,.jpeg,.png,.webp,image/*"
                                    disabled={isCompressingImages}
                                    onChange={handleGalleryAdd}
                                    className="sr-only"
                                />
                            </label>
                        )}
                    </div>

                    {galleryNotice && (
                        <p className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                            {galleryNotice}
                        </p>
                    )}

                    {effectivePlan !== "premium" && (
                        <p className="text-[11px] text-slate-500 leading-snug">
                            Offre {effectivePlan === "pro" ? "Pro" : "gratuite"} : {maxImages} images max.{" "}
                            <Link href="/tarification" target="_blank" className="font-semibold text-[#6D28D9] hover:underline">
                                Passer en Premium pour {imageLimits.premium} images
                            </Link>
                        </p>
                    )}
                </div>
            </div>
        </div>

        {/* 3. BLOC AUTRES CHAMPS (Description, Auteur, Prix, Catégories, etc.) */}
        <div className="order-3 lg:order-3 lg:col-span-8 space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">

                {/* Description */}
                <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">Description</label>
                    <textarea {...form.register("description")} rows={4}
                              aria-invalid={Boolean(form.formState.errors.description)}
                              className={`w-full rounded-lg border px-3 py-2 text-sm resize-none focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.description))}`}></textarea>
                    {form.formState.errors.description && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.description.message}</p>}
                </div>

                {/* Auteur + Éditeur */}
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">Auteur</label>
                        <input type="text" {...form.register("author")}
                               placeholder="Ex: Victor Hugo"
                               aria-invalid={Boolean(form.formState.errors.author)}
                               className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.author))}`} />
                        {form.formState.errors.author && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.author.message}</p>}
                    </div>
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">Éditeur</label>
                        <input type="text" {...form.register("publisher")}
                               placeholder="Ex: Gallimard"
                               aria-invalid={Boolean(form.formState.errors.publisher)}
                               className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.publisher))}`} />
                        {form.formState.errors.publisher && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.publisher.message}</p>}
                    </div>
                </div>

                {/* État du livre + Langue + Quantité */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div data-field="book_condition">
                        <label className="mb-1 block text-sm font-semibold text-slate-700">
                            État du livre <span className="text-red-500">*</span>
                        </label>
                        <div className={`flex gap-4 h-11 items-center rounded-lg px-2 ${form.formState.errors.book_condition ? "border border-red-500 bg-red-50/40" : ""}`}>
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                                <input type="radio" {...form.register("book_condition")} value="neuf"
                                       className="accent-[#6D28D9] w-4 h-4" />
                                Neuf
                            </label>
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                                <input type="radio" {...form.register("book_condition")} value="occas"
                                       className="accent-[#6D28D9] w-4 h-4" />
                                Occasion
                            </label>
                        </div>
                        {form.formState.errors.book_condition && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.book_condition.message}</p>}
                    </div>
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">Langue</label>
                        <select {...form.register("language_id", { setValueAs: toOptionalInt })}
                                aria-invalid={Boolean(form.formState.errors.language_id)}
                                className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.language_id))}`}>
                            <option value="">-- Choisir --</option>
                            {(Array.isArray(refData?.languages) ? refData.languages : []).map(lang => (
                                <option key={lang.id} value={lang.id}>{lang.name_fr}</option>
                            ))}
                        </select>
                        {form.formState.errors.language_id && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.language_id.message}</p>}
                    </div>
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">
                            Quantité <span className="text-red-500">*</span>
                        </label>
                        <div className={`flex items-center h-11 w-full rounded-lg border overflow-hidden focus-within:ring-2 ${
                            form.formState.errors.quantity
                                ? "border-red-500 bg-red-50/40 focus-within:border-red-500 focus-within:ring-red-200"
                                : "border-slate-300 focus-within:border-[#6D28D9] focus-within:ring-[#6D28D9]/20"
                        }`}>
                            <button
                                type="button"
                                onClick={() => {
                                    const current = form.getValues("quantity") || 1;
                                    if (current > 1) {
                                        form.setValue("quantity", current - 1, { shouldValidate: true, shouldDirty: true });
                                    }
                                }}
                                className="h-full px-4 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors border-r border-slate-200"
                            >
                                <Minus className="w-4 h-4" />
                            </button>
                            <input type="number" min="1" step="1"
                                   aria-invalid={Boolean(form.formState.errors.quantity)}
                                   {...form.register("quantity", { valueAsNumber: true })}
                                   className="h-full flex-1 w-full text-center text-sm font-semibold text-slate-700 outline-none appearance-none bg-transparent" />
                            <button
                                type="button"
                                onClick={() => {
                                    const current = form.getValues("quantity") || 1;
                                    form.setValue("quantity", current + 1, { shouldValidate: true, shouldDirty: true });
                                }}
                                className="h-full px-4 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors border-l border-slate-200"
                            >
                                <Plus className="w-4 h-4" />
                            </button>
                        </div>
                        {form.formState.errors.quantity && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.quantity.message}</p>}
                    </div>
                </div>

                {/* Prix · Réduction % · Prix réduit */}
                <div className="grid grid-cols-3 gap-4">
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">Prix (MAD) <span className="text-red-500">*</span></label>
                        <input type="number" step="1" min="0"
                               aria-invalid={Boolean(form.formState.errors.price)}
                               {...form.register("price", { valueAsNumber: true })}
                               onChange={(e) => {
                                   form.register("price", { valueAsNumber: true }).onChange(e);
                                   handlePriceChange(parseFloat(e.target.value));
                               }}
                               className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.price))}`} />
                        {form.formState.errors.price && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.price.message}</p>}
                    </div>
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">Réduction (%)</label>
                        <input type="number" step="1" min="0" max="99"
                               value={discountPercent}
                               onChange={(e) => {
                                 const v = Math.min(99, Math.max(0, parseInt(e.target.value) || 0)).toString();
                                 handleDiscountPercentChange(v === "0" && e.target.value === "" ? "" : v);
                               }}
                               placeholder="0"
                               className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/20" />
                        <p className="mt-1 text-xs text-slate-400">Calcule le prix réduit</p>
                    </div>
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">Prix réduit</label>
                        <input type="number" step="1" min="0"
                               aria-invalid={Boolean(form.formState.errors.discount_price)}
                               {...form.register("discount_price", { setValueAs: v => (v === "" || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v) })}
                               onChange={(e) => {
                                   form.register("discount_price", { setValueAs: v => (v === "" || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v) }).onChange(e);
                                   handleDiscountPriceChange(e.target.value === "" || isNaN(parseFloat(e.target.value)) ? null : parseFloat(e.target.value));
                               }}
                               placeholder="Optionnel"
                               className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.discount_price))}`} />
                        {form.formState.errors.discount_price && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.discount_price.message}</p>}
                    </div>
                </div>

                {/* Catégories hiérarchiques */}
                <div data-field="category_id">
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                        Catégorie <span className="text-red-500">*</span>
                    </label>
                    <div className="space-y-2">

                        {/* Niveau 1 */}
                        <select value={selectedCategoryPath[0]?.id ?? ""}
                                aria-invalid={Boolean(form.formState.errors.category_id)}
                                onChange={(e) => handleCategoryChange(e.target.value ? parseInt(e.target.value) : "")}
                                className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none ${fieldBorderClass(Boolean(form.formState.errors.category_id))}`}>
                            <option value="">-- Choisir une catégorie --</option>
                            {l1Categories.map(cat => (
                                <option key={cat.id} value={cat.id}>{cat.name_fr}</option>
                            ))}
                        </select>

                        {/* Niveau 2 */}
                        {l2Categories.length > 0 && (
                            <select value={selectedCategoryPath[1]?.id ?? ""}
                                    onChange={(e) => handleCategoryChange(e.target.value ? parseInt(e.target.value) : "")}
                                    className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/20">
                                <option value="">-- Sous-catégorie --</option>
                                {l2Categories.map(cat => (
                                    <option key={cat.id} value={cat.id}>{cat.name_fr}</option>
                                ))}
                            </select>
                        )}

                        {/* Niveau 3 */}
                        {l3Categories.length > 0 && (
                            <select value={selectedCategoryPath[2]?.id ?? ""}
                                    onChange={(e) => handleCategoryChange(e.target.value ? parseInt(e.target.value) : "")}
                                    className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#6D28D9] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/20">
                                <option value="">-- Spécialité --</option>
                                {l3Categories.map(cat => (
                                    <option key={cat.id} value={cat.id}>{cat.name_fr}</option>
                                ))}
                            </select>
                        )}
                    </div>
                    {form.formState.errors.category_id && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.category_id.message}</p>}
                </div>

                {/* Niveau + Matière */}
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">
                            Niveau {levelIsNA ? "" : "(Optionnel)"}
                        </label>
                        <select {...form.register("level_id", { setValueAs: toOptionalInt })}
                                disabled={levelIsNA}
                                aria-invalid={Boolean(form.formState.errors.level_id)}
                                className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${fieldBorderClass(Boolean(form.formState.errors.level_id))}`}>
                            {levelIsNA ? (
                                <option value={naLevel?.id ?? ""}>{naLevel?.name_fr || "Non applicable"}</option>
                            ) : (
                                <>
                                    <option value="">-- Choisir --</option>
                                    {levelOptions.map(level => (
                                        <option key={level.id} value={level.id}>{level.name_fr}</option>
                                    ))}
                                </>
                            )}
                        </select>
                        {form.formState.errors.level_id && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.level_id.message}</p>}
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-semibold text-slate-700">
                            Matière {subjectIsNA ? "" : "(Optionnel)"}
                        </label>
                        <select {...form.register("subject_id", { setValueAs: toOptionalInt })}
                                disabled={subjectIsNA}
                                aria-invalid={Boolean(form.formState.errors.subject_id)}
                                className={`h-11 w-full rounded-lg border px-3 text-sm focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${fieldBorderClass(Boolean(form.formState.errors.subject_id))}`}>
                            {subjectIsNA ? (
                                <option value={naSubject?.id ?? ""}>{naSubject?.name_fr || "Non applicable"}</option>
                            ) : (
                                <>
                                    <option value="">-- Choisir --</option>
                                    {subjectOptions.map(subject => (
                                        <option key={subject.id} value={subject.id}>{subject.name_fr}</option>
                                    ))}
                                </>
                            )}
                        </select>
                        {form.formState.errors.subject_id && <p className="mt-1 text-xs font-medium text-red-600">{form.formState.errors.subject_id.message}</p>}
                    </div>
                </div>

            </div>{/* fin card */}

            {isEditMode ? (
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                    type="submit"
                    disabled={isSubmitting || isCompressingImages}
                    className="h-12 flex-1 rounded-lg bg-[#6D28D9] text-sm font-bold text-white hover:bg-violet-800 transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
                >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                        Enregistrement...
                      </>
                    ) : (
                      'Enregistrer les modifications'
                    )}
                </button>
                {onCancel && (
                  <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={onCancel}
                      className="h-12 px-6 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-70 cursor-pointer"
                  >
                      Quitter
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                    type="submit"
                    disabled={isSubmitting || isCompressingImages}
                    className="h-12 flex-1 rounded-lg bg-[#6D28D9] px-4 text-sm font-bold text-white hover:bg-violet-800 transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
                >
                    {submitMode === "exit" ? (
                      <>
                        <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                        Publication...
                      </>
                    ) : (
                      'Publier et quitter'
                    )}
                </button>
                <button
                    type="button"
                    disabled={isSubmitting || isCompressingImages}
                    onClick={() => form.handleSubmit((values) => submitListing(values, "add_another"), onInvalid)()}
                    className="h-12 flex-1 rounded-lg border-2 border-[#6D28D9] bg-violet-50 px-4 text-sm font-bold text-[#6D28D9] hover:bg-violet-100 transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
                >
                    {submitMode === "add_another" ? (
                      <>
                        <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                        Publication...
                      </>
                    ) : (
                      'Publier et ajouter une autre'
                    )}
                </button>
                {onCancel && (
                  <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={onCancel}
                      className="h-12 px-5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-70 cursor-pointer"
                  >
                      Quitter
                  </button>
                )}
              </div>
            )}
        </div>{/* fin colonne droite */}
      </form>
    </div>
  );
}
