"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  FileText,
  FolderSearch,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Layers,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import api from "@/lib/axios";
import { useToast } from "@/components/Toast";
import { CATEGORIES, categoryLabel } from "@/lib/reference-data";
import {
  buildListingPath,
  resolveListingCover,
  type ListingSummary,
} from "@/lib/listings-api";
import {
  ebookDownloadUrl,
  ebookPublicUrl,
  formatFileSize,
  resolveEbookCoverUrl,
  type EbookItem,
} from "@/lib/ebooks-api";
import { SITE_URL } from "@/lib/site-url";
import { encodeShareToken } from "@/lib/share-token";
import {
  buildCarouselCaption,
  buildCarouselSlideHtml,
  buildCarouselSlides,
  buildSocialCaption,
  buildSocialMockupHtml,
  CAROUSEL_MAX_BOOKS,
  FIRST_COMMENT_INTROS,
  MAIN_LIBRAIRIE_HANDS,
  MAIN_LIBRAIRIE_PLANS,
  MOCKUP_FORMATS,
  MOCKUP_THEMES,
  resolveMainLibrairieHand,
  resolveMainLibrairiePlan,
  SOCIAL_MOCKUP_TEMPLATES,
  type MainLibrairieHandTone,
  type MainLibrairieScenePlan,
  type MockupFormat,
  type MockupTemplateId,
  type MockupThemeId,
  type SocialBookItem,
  type SocialNetwork,
} from "@/lib/social-mockups";

interface ApiListing extends ListingSummary {
  author?: string | null;
  description?: string | null;
  book?: (ListingSummary["book"] & { description?: string | null }) | null;
  category?: { code?: string; name_fr?: string } | null;
}

function toSocialBook(item: ApiListing): SocialBookItem {
  const original = Number(item.price) || 0;
  const discounted = Number(item.discount_price);
  const hasPromo =
    item.discount_price != null &&
    Number.isFinite(discounted) &&
    discounted > 0 &&
    discounted < original;

  const rawAuthors = item.book?.authors;
  const authorFromBook = Array.isArray(rawAuthors)
    ? rawAuthors.filter(Boolean).join(", ")
    : typeof rawAuthors === "string"
      ? rawAuthors
      : null;

  return {
    id: item.id,
    title: item.title,
    isbn: item.isbn_13 || item.book?.isbn_13 || null,
    price: hasPromo ? discounted : original,
    originalPrice: hasPromo ? original : null,
    condition: item.book_condition,
    author: authorFromBook || item.author?.trim() || null,
    city: item.user?.profile?.city?.name ?? null,
    categoryCode: item.category?.code ?? null,
    categoryName: item.category?.name_fr ?? null,
    summary: item.description?.trim() || item.book?.description?.trim() || null,
    coverDataUri: resolveListingCover(item),
    url: `${SITE_URL}${buildListingPath(item)}`,
  };
}

function ebookToSocialBook(eb: EbookItem): SocialBookItem {
  return {
    id: eb.id,
    title: eb.title,
    price: 0,
    originalPrice: null,
    condition: "pdf",
    author: eb.author ?? null,
    city: null,
    categoryCode: eb.category_code ?? null,
    categoryName: eb.category_code ? categoryLabel(eb.category_code) : "Ebook PDF Gratuit",
    summary: eb.description ?? null,
    coverDataUri: resolveEbookCoverUrl(eb),
    url: ebookPublicUrl(eb.slug),
    isFreeEbook: true,
    pageCount: eb.page_count ?? null,
    fileSizeLabel: formatFileSize(eb.file_size),
    license: eb.license,
    downloadUrl: ebookDownloadUrl(eb.slug),
  };
}

function isSingleBookTemplate(tpl: MockupTemplateId): boolean {
  return (
    tpl === "livre-star" ||
    tpl === "story-realiste" ||
    tpl === "main-librairie" ||
    tpl === "ebook-gratuit"
  );
}

const FLAT_CATEGORIES = CATEGORIES.flatMap((fam) => [
  { code: fam.code, name: fam.name },
  ...(fam.children ?? []).map((c) => ({ code: c.code, name: `${fam.name} — ${c.name}` })),
]);

export default function AdminMarketingClient() {
  const { success, error: toastError } = useToast();

  // Configuration visuelle
  const [mode, setMode] = useState<"single" | "carousel">("single");
  const [carouselSlideIndex, setCarouselSlideIndex] = useState(0);
  const [format, setFormat] = useState<MockupFormat>("post");
  const [template, setTemplate] = useState<MockupTemplateId>("selection-5");
  const [theme, setTheme] = useState<MockupThemeId>("violet-royal");
  const [scenePlan, setScenePlan] = useState<MainLibrairieScenePlan>("etals");
  const [handTone, setHandTone] = useState<MainLibrairieHandTone>("mate");
  const [showOverlay, setShowOverlay] = useState(true);
  const [showSafeGuides, setShowSafeGuides] = useState(true);

  // Textes & lien cliquable
  const [topBadge, setTopBadge] = useState("LES ROMANS DU JOUR");
  const [headline, setHeadline] = useState("5 Pépites à Ne Pas Rater");
  const [subtitle, setSubtitle] = useState("Disponibles dès maintenant sur LivreZone");
  const [targetCategory, setTargetCategory] = useState("ROMANS");
  const [customUrlOverride, setCustomUrlOverride] = useState<string | null>(null);

  // Recherche & sélection d'annonces / ebooks gratuits
  const [sourceTab, setSourceTab] = useState<"listings" | "ebooks">("listings");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [onlyPromo, setOnlyPromo] = useState(false);
  const [results, setResults] = useState<ApiListing[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [ebooks, setEbooks] = useState<EbookItem[]>([]);
  const [loadingEbooks, setLoadingEbooks] = useState(true);
  const [scanningEbooks, setScanningEbooks] = useState(false);
  const [selectedBooks, setSelectedBooks] = useState<SocialBookItem[]>([]);

  // Export & Réseaux
  const [downloading, setDownloading] = useState(false);
  const [sharingTarget, setSharingTarget] = useState<string | null>(null);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [network, setNetwork] = useState<SocialNetwork>("facebook");
  const [commentSeed, setCommentSeed] = useState<number>(0);
  const rerollCommentSeed = useCallback(
    () =>
      setCommentSeed((prev) => {
        const n = FIRST_COMMENT_INTROS.length;
        return (prev + 1 + Math.floor(Math.random() * (n - 1))) % n;
      }),
    [],
  );
  const [postTextOverride, setPostTextOverride] = useState<string | null>(null);
  const [firstCommentOverride, setFirstCommentOverride] = useState<string | null>(null);

  const activeTemplateMeta =
    SOCIAL_MOCKUP_TEMPLATES.find((t) => t.id === template) ?? SOCIAL_MOCKUP_TEMPLATES[0];
  const formatSpec = MOCKUP_FORMATS[format];

  const derivedUrl = useMemo(() => {
    if (selectedBooks.length > 0 && selectedBooks.every((b) => b.isFreeEbook)) {
      if (isSingleBookTemplate(template) && selectedBooks[0]?.url) {
        return selectedBooks[0].url;
      }
      return `${SITE_URL}/ebooks`;
    }
    if (isSingleBookTemplate(template) && selectedBooks[0]?.url) {
      return selectedBooks[0].url;
    }
    if (targetCategory) {
      return `${SITE_URL}/annonces?category=${encodeURIComponent(targetCategory)}`;
    }
    return `${SITE_URL}/annonces`;
  }, [targetCategory, template, selectedBooks]);

  const customUrl = customUrlOverride ?? derivedUrl;

  useEffect(() => {
    let cancelled = false;
    const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const preselectSlug = params?.get("ebook") ?? null;

    (async () => {
      try {
        const { data } = await api.get("/admin/ebooks");
        if (cancelled) return;
        const rows: EbookItem[] = Array.isArray(data?.data) ? data.data : [];
        setEbooks(rows);
        if (preselectSlug) {
          const match = rows.find((e) => e.slug === preselectSlug);
          if (match) {
            const mapped = ebookToSocialBook(match);
            setSourceTab("ebooks");
            setTemplate("ebook-gratuit");
            setTheme("emeraude-savoir");
            setTopBadge("EBOOK PDF GRATUIT");
            setHeadline(mapped.title);
            setSubtitle(mapped.summary || "Œuvre libre de droit • Format PDF • Lien en commentaire");
            setSelectedBooks([mapped]);
            setCustomUrlOverride(null);
          }
        }
      } catch {
        // Silencieux au démarrage
      } finally {
        if (!cancelled) setLoadingEbooks(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleQuickScanEbooks = async () => {
    setScanningEbooks(true);
    try {
      const { data } = await api.post("/admin/ebooks/scan");
      const rows: EbookItem[] = Array.isArray(data?.ebooks) ? data.ebooks : [];
      setEbooks(rows);
      success(
        `Scan terminé : ${data?.scanned_files ?? 0} PDF trouvés (${data?.created ?? 0} ajoutés, ${data?.covers_imported ?? 0} couvertures importées).`,
      );
    } catch {
      toastError("Erreur lors du scan du dossier storage/app/ebooks.");
    } finally {
      setScanningEbooks(false);
    }
  };

  // Charge les annonces publiques avec filtres
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingList(true);
      try {
        const params: Record<string, string | number> = {
          limit: 24,
          sort: "latest",
        };
        if (searchTerm.trim()) params.search = searchTerm.trim();
        if (filterCategory) params.category = filterCategory;
        const { data } = await api.get("/listings", { params });
        if (!cancelled) {
          const rows: ApiListing[] = Array.isArray(data?.data) ? data.data : [];
          setResults(rows);
          // Pré-remplit une sélection initiale la première fois
          setSelectedBooks((prev) =>
            prev.length > 0 ? prev : rows.slice(0, 5).map(toSocialBook),
          );
          rerollCommentSeed();
        }
      } catch {
        if (!cancelled) toastError("Impossible de charger les annonces.");
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm, filterCategory, toastError, rerollCommentSeed]);

  const filteredResults = useMemo(() => {
    if (!onlyPromo) return results;
    return results.filter(
      (r) =>
        r.discount_price != null &&
        Number(r.discount_price) > 0 &&
        Number(r.discount_price) < Number(r.price),
    );
  }, [results, onlyPromo]);

  const maxBooks = mode === "carousel" ? CAROUSEL_MAX_BOOKS : activeTemplateMeta.maxBooks;

  const effectiveBooks = useMemo(
    () => selectedBooks.slice(0, maxBooks),
    [selectedBooks, maxBooks],
  );

  const carouselSlides = useMemo(
    () => buildCarouselSlides(effectiveBooks),
    [effectiveBooks],
  );

  const safeSlideIndex = Math.max(0, Math.min(carouselSlides.length - 1, carouselSlideIndex));
  const activeCarouselSlide = carouselSlides[safeSlideIndex] ?? carouselSlides[0];

  const sharePageUrl = useMemo(() => {
    if (effectiveBooks.length > 0 && effectiveBooks.every((b) => b.isFreeEbook)) {
      return customUrl;
    }
    try {
      const ids = effectiveBooks
        .filter((b) => !b.isFreeEbook)
        .map((b) => b.id)
        .filter((id): id is number => typeof id === "number" && id > 0);
      if (ids.length === 0) return customUrl;
      const token = encodeShareToken({
        t: template,
        f: format,
        th: theme,
        b: topBadge,
        h: headline,
        s: subtitle,
        cn: targetCategory ? categoryLabel(targetCategory) || targetCategory : undefined,
        u: customUrl,
        ...(template === "main-librairie"
          ? { sp: scenePlan, ht: handTone, ov: showOverlay ? undefined : false }
          : {}),
        ids,
      });
      return `${SITE_URL}/partage?d=${encodeURIComponent(token)}`;
    } catch {
      return customUrl;
    }
  }, [
    effectiveBooks,
    template,
    format,
    theme,
    topBadge,
    headline,
    subtitle,
    targetCategory,
    customUrl,
    scenePlan,
    handTone,
    showOverlay,
  ]);

  const generatedCaptions = useMemo(() => {
    const catName = targetCategory ? categoryLabel(targetCategory) || targetCategory : "Livres";
    if (mode === "carousel") {
      return buildCarouselCaption({
        network,
        books: effectiveBooks,
        categoryName: catName,
        targetUrl: customUrl,
        headline,
        topBadge,
        commentSeed,
      });
    }
    return buildSocialCaption({
      network,
      template,
      books: effectiveBooks,
      categoryName: catName,
      targetUrl: network === "whatsapp" ? sharePageUrl : customUrl,
      headline,
      topBadge,
      commentSeed,
    });
  }, [mode, network, template, effectiveBooks, targetCategory, customUrl, sharePageUrl, headline, topBadge, commentSeed]);

  const postText = postTextOverride ?? generatedCaptions.postText;
  const firstComment = firstCommentOverride ?? generatedCaptions.firstComment;

  const handleTemplateChange = (next: MockupTemplateId) => {
    setTemplate(next);
    setCustomUrlOverride(null);
    setPostTextOverride(null);
    setFirstCommentOverride(null);
    rerollCommentSeed();
    if (next === "ebook-gratuit") {
      setSourceTab("ebooks");
    }
    const meta = SOCIAL_MOCKUP_TEMPLATES.find((t) => t.id === next);
    if (meta) {
      setTopBadge(meta.defaultTopBadge);
      setHeadline(meta.defaultHeadline);
      setSubtitle(meta.defaultSubtitle);
    }
  };

  const toggleBook = (item: ApiListing) => {
    const exists = selectedBooks.some((b) => !b.isFreeEbook && b.id === item.id);
    if (exists) {
      setSelectedBooks((prev) => prev.filter((b) => !(!b.isFreeEbook && b.id === item.id)));
      return;
    }
    const mapped = toSocialBook(item);
    rerollCommentSeed();
    if (mode === "single" && isSingleBookTemplate(template)) {
      setSelectedBooks([mapped]);
      setHeadline(mapped.title);
      return;
    }
    if (selectedBooks.length >= maxBooks) {
      toastError(`Maximum ${maxBooks} livres pour ce mode.`);
      return;
    }
    setSelectedBooks((prev) => [...prev, mapped]);
  };

  const toggleEbook = (eb: EbookItem) => {
    const exists = selectedBooks.some((b) => b.isFreeEbook && b.id === eb.id);
    if (exists) {
      setSelectedBooks((prev) => prev.filter((b) => !(b.isFreeEbook && b.id === eb.id)));
      return;
    }
    const mapped = ebookToSocialBook(eb);
    rerollCommentSeed();
    if (mode === "single" && isSingleBookTemplate(template)) {
      setSelectedBooks([mapped]);
      setHeadline(mapped.title);
      if (mapped.summary) setSubtitle(mapped.summary);
      return;
    }
    if (selectedBooks.length >= maxBooks) {
      toastError(`Maximum ${maxBooks} livres pour ce mode.`);
      return;
    }
    setSelectedBooks((prev) => [...prev, mapped]);
  };

  const moveBook = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= selectedBooks.length) return;
    setSelectedBooks((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const previewHtml = useMemo(() => {
    if (mode === "carousel") {
      return buildCarouselSlideHtml({
        format,
        theme,
        topBadge,
        headline,
        subtitle,
        targetUrl: customUrl,
        categoryName: targetCategory ? categoryLabel(targetCategory) : undefined,
        books: effectiveBooks,
        slideIndex: safeSlideIndex,
        showSafeGuides: format === "story" && showSafeGuides,
      }).html;
    }
    const planMeta = resolveMainLibrairiePlan(scenePlan);
    const handMeta = resolveMainLibrairieHand(handTone);
    return buildSocialMockupHtml({
      template,
      format,
      theme,
      topBadge,
      headline,
      subtitle,
      targetUrl: customUrl,
      categoryName: targetCategory ? categoryLabel(targetCategory) : undefined,
      books: effectiveBooks,
      backdropDataUri:
        template === "story-realiste"
          ? "/marketing/bg-librairie-comptoir.jpg"
          : template === "main-librairie"
            ? `/marketing/${planMeta.backdropFile}`
            : undefined,
      handDataUri:
        template === "main-librairie" ? `/marketing/${handMeta.handFile}` : undefined,
      scenePlan,
      handTone,
      showOverlay,
      showSafeGuides: format === "story" && showSafeGuides,
    });
  }, [
    mode,
    safeSlideIndex,
    template,
    format,
    theme,
    topBadge,
    headline,
    subtitle,
    customUrl,
    targetCategory,
    effectiveBooks,
    scenePlan,
    handTone,
    showOverlay,
    showSafeGuides,
  ]);

  const renderPngBlob = async (): Promise<{ blob: Blob; filename: string } | null> => {
    if (effectiveBooks.length === 0) {
      toastError("Sélectionnez au moins 1 livre avant d'exporter.");
      return null;
    }
    const payloadObj = {
      template,
      format,
      theme,
      topBadge,
      headline,
      subtitle,
      targetUrl: customUrl,
      categoryCode: targetCategory || null,
      categoryName: targetCategory ? categoryLabel(targetCategory) : null,
      ...(template === "main-librairie"
        ? { scenePlan, handTone, showOverlay }
        : {}),
      books: effectiveBooks,
    };
    // Encodage base64url pour éviter les faux positifs SQLi/XSS du WAF Coraza
    // sur les apostrophes françaises ou caractères arabes des titres/auteurs.
    const bytes = new TextEncoder().encode(JSON.stringify(payloadObj));
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const encoded = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

    const res = await fetch("/api/admin/marketing/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ data: encoded }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Échec du rendu PNG (${res.status})`);
    }
    const blob = await res.blob();
    const filename = `livrezone-${template}-${format}-${formatSpec.width}x${formatSpec.height}.png`;
    return { blob, filename };
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const tryCopyImageToClipboard = async (blob: Blob): Promise<boolean> => {
    try {
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return true;
    } catch {
      return false;
    }
  };

  const tryNativeShareFile = async (blob: Blob, filename: string, text: string): Promise<boolean> => {
    try {
      if (typeof navigator === "undefined" || !navigator.share) return false;
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) return false;
      await navigator.share({ files: [file], title: headline || "LivreZone", text });
      return true;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return true;
      return false;
    }
  };

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const rendered = await renderPngBlob();
      if (!rendered) return;
      triggerDownload(rendered.blob, rendered.filename);
      success("Affiche PNG haute définition téléchargée !");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Erreur lors de l'export PNG");
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadCarouselZip = async () => {
    if (effectiveBooks.length === 0) {
      toastError("Sélectionnez au moins 1 livre avant de générer le carrousel.");
      return;
    }
    setDownloading(true);
    try {
      const payloadObj = {
        format,
        theme,
        topBadge,
        headline,
        subtitle,
        targetUrl: customUrl,
        categoryName: targetCategory ? categoryLabel(targetCategory) : null,
        books: effectiveBooks,
      };
      const bytes = new TextEncoder().encode(JSON.stringify(payloadObj));
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      const encoded = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

      const res = await fetch("/api/admin/marketing/render-carousel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ data: encoded }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `Échec du rendu Carrousel (${res.status})`);
      }
      const blob = await res.blob();
      const filename = `livrezone-carrousel-${carouselSlides.length}slides-${formatSpec.width}x${formatSpec.height}.zip`;
      triggerDownload(blob, filename);
      success(`Carrousel ZIP (${carouselSlides.length} slides HD) téléchargé !`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Erreur lors de la génération du ZIP");
    } finally {
      setDownloading(false);
    }
  };

  const handleModeChange = (next: "single" | "carousel") => {
    setMode(next);
    setPostTextOverride(null);
    setFirstCommentOverride(null);
    rerollCommentSeed();
    if (next === "carousel") {
      setFormat("post");
      setCarouselSlideIndex(0);
    }
  };

  const handleCopyImage = async () => {
    setSharingTarget("clipboard");
    setShareMenuOpen(false);
    try {
      const rendered = await renderPngBlob();
      if (!rendered) return;
      const copied = await tryCopyImageToClipboard(rendered.blob);
      if (copied) {
        success("Affiche PNG copiée ! Faites Ctrl+V pour la coller.");
      } else {
        triggerDownload(rendered.blob, rendered.filename);
        success("Copie image non supportée par ce navigateur — fichier PNG téléchargé.");
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Erreur lors de la copie de l'image");
    } finally {
      setSharingTarget(null);
    }
  };

  const handleShareNetwork = async (target: "whatsapp" | "facebook" | "instagram") => {
    setNetwork(target);
    setPostTextOverride(null);
    setFirstCommentOverride(null);
    setShareMenuOpen(false);

    const catName = targetCategory ? categoryLabel(targetCategory) || targetCategory : "Livres";
    const captionForTarget = buildSocialCaption({
      network: target,
      template,
      books: effectiveBooks,
      categoryName: catName,
      // Pour WhatsApp, on passe sharePageUrl pour que l'aperçu affiche le mockup
      // généré et redirige au clic vers la catégorie/annonce.
      targetUrl: target === "whatsapp" ? sharePageUrl : customUrl,
      headline,
      topBadge,
    }).postText;

    // Facebook : pour éviter la pénalité d'algorithme des posts contenant un lien,
    // on prépare l'affiche PNG + copie le descriptif SANS lien, et l'admin colle
    // les liens individuels en premier commentaire sur sa page Facebook.
    if (target === "facebook") {
      setSharingTarget(target);
      try {
        const rendered = await renderPngBlob();
        if (!rendered) return;
        triggerDownload(rendered.blob, rendered.filename);
        await navigator.clipboard?.writeText(captionForTarget).catch(() => undefined);
        success(
          "Affiche PNG téléchargée & descriptif (sans lien) copié ! Publiez la photo sur Facebook puis collez le 1er commentaire.",
        );
      } catch (err) {
        toastError(err instanceof Error ? err.message : "Erreur lors de la préparation Facebook");
      } finally {
        setSharingTarget(null);
      }
      return;
    }

    if (target === "whatsapp") {
      window.open(
        `https://api.whatsapp.com/send?text=${encodeURIComponent(captionForTarget)}`,
        "_blank",
        "noopener,noreferrer",
      );
      return;
    }

    // Instagram (pas d'URL web sharer.php côté Meta) : partage fichier natif sur mobile ou téléchargement PNG + descriptif sur PC
    setSharingTarget(target);
    try {
      const rendered = await renderPngBlob();
      if (!rendered) return;

      const sharedNatively = await tryNativeShareFile(rendered.blob, rendered.filename, captionForTarget);
      if (sharedNatively) return;

      const copiedImg = await tryCopyImageToClipboard(rendered.blob);
      if (!copiedImg) {
        triggerDownload(rendered.blob, rendered.filename);
      }
      window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
      success(
        copiedImg
          ? "Image copiée et Instagram ouvert (utilisez Mobile pour poster directement en Story)."
          : "Affiche téléchargée et Instagram ouvert !",
      );
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Erreur lors du partage Instagram");
    } finally {
      setSharingTarget(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      success(`${label} copié dans le presse-papiers !`);
    } catch {
      toastError("Impossible de copier dans le presse-papiers.");
    }
  };

  // Calcul d'échelle pour afficher l'iframe 1080×1920 ou 1080×1350 proprement
  const previewWidth = 360;
  const scale = previewWidth / formatSpec.width;
  const previewHeight = Math.round(formatSpec.height * scale);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-purple-100 text-[#6D28D9] flex items-center justify-center">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">Studio Marketing & Affiches</h1>
            <p className="text-xs text-gray-500">
              Générez des visuels PNG haute netteté (Stories & Posts) et leurs textes prêts à publier.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200">
            <button
              type="button"
              onClick={() => handleModeChange("single")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === "single"
                  ? "bg-white text-[#6D28D9] shadow-xs"
                  : "text-gray-600 hover:text-slate-900"
              }`}
            >
              Affiche simple
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("carousel")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === "carousel"
                  ? "bg-[#6D28D9] text-white shadow-xs"
                  : "text-gray-600 hover:text-slate-900"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Carrousel (FB/Insta)
            </button>
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setShareMenuOpen((prev) => !prev)}
              disabled={Boolean(sharingTarget) || effectiveBooks.length === 0}
              className="inline-flex items-center gap-2 bg-white border border-gray-200 hover:border-purple-300 text-slate-800 disabled:opacity-50 font-bold text-sm px-4 py-2.5 rounded-xl shadow-xs transition-all cursor-pointer"
            >
              {sharingTarget ? <Loader2 className="h-4 w-4 animate-spin text-[#6D28D9]" /> : <Share2 className="h-4 w-4 text-[#6D28D9]" />}
              <span>Partager</span>
            </button>

            {shareMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-52 bg-white border border-gray-100 shadow-xl rounded-xl z-30 py-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleShareNetwork("facebook")}
                  className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-[#1877F2] font-semibold items-center gap-2.5 cursor-pointer"
                >
                  <svg className="h-4 w-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c4.56-.93 8-4.96 8-9.75z" />
                  </svg>
                  Facebook
                </button>
                <button
                  type="button"
                  onClick={() => handleShareNetwork("whatsapp")}
                  className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-[#25D366] font-semibold items-center gap-2.5 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => handleShareNetwork("instagram")}
                  className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-[#E1306C] font-semibold items-center gap-2.5 cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                  </svg>
                  Instagram (Story / Post)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShareMenuOpen(false);
                    copyText(sharePageUrl, "Lien de partage");
                  }}
                  className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-gray-700 font-semibold items-center gap-2.5 border-t border-gray-100 mt-1 pt-2 cursor-pointer"
                >
                  <Copy className="w-4 h-4 shrink-0" />
                  Copier le lien de partage
                </button>
                <button
                  type="button"
                  onClick={handleCopyImage}
                  className="flex w-full text-left px-4 py-2.5 hover:bg-gray-50 text-gray-700 font-semibold items-center gap-2.5 cursor-pointer"
                >
                  <Copy className="w-4 h-4 shrink-0" />
                  Copier l&apos;image PNG
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={mode === "carousel" ? handleDownloadCarouselZip : handleDownloadPng}
            disabled={downloading || effectiveBooks.length === 0}
            className="inline-flex items-center gap-2 bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white font-black text-sm px-5 py-2.5 rounded-xl shadow-md transition-all cursor-pointer"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span>
              {downloading
                ? mode === "carousel"
                  ? `Génération ${carouselSlides.length} slides…`
                  : "Rendu Chromium en cours…"
                : mode === "carousel"
                  ? `Télécharger Carrousel (.zip)`
                  : "Télécharger PNG HD"}
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Colonne gauche : Configuration & Sélection des livres */}
        <div className="xl:col-span-7 space-y-5">
          {/* 1. Format, Modèle, Thème */}
          <section className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-5">
            <div>
              <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide mb-3">
                1. Format & Modèle
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                {(Object.keys(MOCKUP_FORMATS) as MockupFormat[]).map((fKey) => {
                  const spec = MOCKUP_FORMATS[fKey];
                  const active = format === fKey;
                  return (
                    <button
                      key={fKey}
                      type="button"
                      onClick={() => setFormat(fKey)}
                      className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                        active
                          ? "border-[#6D28D9] bg-purple-50/70"
                          : "border-gray-200 hover:border-purple-200"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-black text-sm text-slate-900">{spec.label}</span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#6D28D9]">
                          {spec.ratio}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 mt-1">{spec.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              {mode === "carousel" ? (
                <div className="mb-4 rounded-xl border border-purple-200 bg-purple-50/70 p-4 flex items-start gap-3">
                  <div className="h-9 w-9 rounded-lg bg-[#6D28D9] text-white flex items-center justify-center shrink-0">
                    <Layers className="h-4 w-4" />
                  </div>
                  <div className="text-xs text-slate-700 leading-relaxed">
                    <p className="font-black text-slate-900">
                      Carrousel automatique — {carouselSlides.length} slides ({effectiveBooks.length} livre{effectiveBooks.length > 1 ? "s" : ""})
                    </p>
                    <p className="mt-0.5 text-gray-600">
                      <strong>Slide 1 :</strong> Couverture éventail • <strong>Slides 2–{Math.max(2, effectiveBooks.length + 1)} :</strong> 1 livre par slide • <strong>Slide {carouselSlides.length} :</strong> Appel à l&apos;action (liens en 1er commentaire). Max {CAROUSEL_MAX_BOOKS} livres (10 slides Meta).
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                  {SOCIAL_MOCKUP_TEMPLATES.map((tpl) => {
                    const active = template === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleTemplateChange(tpl.id)}
                        className={`text-left p-3 rounded-xl border-2 transition-all cursor-pointer ${
                          active
                            ? "border-[#F97316] bg-orange-50/60"
                            : "border-gray-200 hover:border-orange-200"
                        }`}
                      >
                        <div className="font-black text-xs text-slate-900">{tpl.name}</div>
                        <p className="text-[11px] text-gray-500 mt-1 leading-snug">{tpl.description}</p>
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-2">Thème couleur</label>
                <div className="flex flex-wrap gap-2.5">
                  {(Object.keys(MOCKUP_THEMES) as MockupThemeId[]).map((tKey) => {
                    const th = MOCKUP_THEMES[tKey];
                    const active = theme === tKey;
                    return (
                      <button
                        key={tKey}
                        type="button"
                        onClick={() => setTheme(tKey)}
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-gray-200 bg-white text-slate-700 hover:bg-gray-50"
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-black/20"
                          style={{ backgroundColor: th.swatch }}
                        />
                        <span>{th.name}</span>
                        {tKey === "violet-royal" && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-[#6D28D9] font-extrabold">
                            Identité
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {template === "main-librairie" && (
                <div className="mt-4 rounded-xl border border-purple-200 bg-purple-50/50 p-4 space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-2">
                      Plan caméra & décor librairie
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {MAIN_LIBRAIRIE_PLANS.map((p) => {
                        const active = scenePlan === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setScenePlan(p.id)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                              active
                                ? "border-[#6D28D9] bg-[#6D28D9] text-white"
                                : "border-gray-200 bg-white text-slate-700 hover:border-purple-300"
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-2">
                      Teinte de la main
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {MAIN_LIBRAIRIE_HANDS.map((h) => {
                        const active = handTone === h.id;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => setHandTone(h.id)}
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                              active
                                ? "border-slate-900 bg-slate-900 text-white"
                                : "border-gray-200 bg-white text-slate-700 hover:bg-gray-50"
                            }`}
                          >
                            <span
                              className="h-3.5 w-3.5 rounded-full border border-black/20"
                              style={{ backgroundColor: h.swatch }}
                            />
                            <span>{h.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showOverlay}
                      onChange={(e) => setShowOverlay(e.target.checked)}
                      className="rounded border-gray-300 text-[#6D28D9] focus:ring-[#6D28D9]"
                    />
                    Afficher le logo LivreZone, le prix, l&apos;état et les infos du livre
                  </label>
                </div>
              )}
            </div>
          </section>

          {/* 2. Textes & Lien */}
          <section className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide">
              2. Textes & Lien cliquable
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Badge du haut</label>
                <input
                  type="text"
                  value={topBadge}
                  onChange={(e) => setTopBadge(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#6D28D9]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Catégorie du lien</label>
                <select
                  value={targetCategory}
                  onChange={(e) => {
                    setTargetCategory(e.target.value);
                    setFilterCategory(e.target.value);
                    setCustomUrlOverride(null);
                  }}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#6D28D9]"
                >
                  <option value="">Toutes les annonces</option>
                  {FLAT_CATEGORIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Titre principal</label>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#6D28D9]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Sous-titre</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#6D28D9]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-600 mb-1">
                  URL cible (utilisée en 1er commentaire — jamais dans le descriptif Facebook)
                </label>
                <input
                  type="text"
                  value={customUrl}
                  onChange={(e) => setCustomUrlOverride(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6D28D9]"
                />
              </div>
            </div>
          </section>

          {/* 3. Sélection & Ordre des livres */}
          <section className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                3. Livres sélectionnés ({effectiveBooks.length}/{maxBooks})
              </h2>
              {selectedBooks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedBooks([])}
                  className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                >
                  Tout vider
                </button>
              )}
            </div>

            {selectedBooks.length > 0 && (
              <div className="space-y-2 bg-purple-50/50 border border-purple-100 rounded-xl p-3">
                {selectedBooks.map((b, idx) => (
                  <div
                    key={`${b.isFreeEbook ? "eb" : "ls"}-${b.id ?? idx}`}
                    className={`flex items-center gap-3 bg-white rounded-lg p-2 border ${
                      idx < maxBooks ? "border-purple-200" : "border-gray-200 opacity-50"
                    }`}
                  >
                    <span className="h-6 w-6 rounded-full bg-[#6D28D9] text-white text-xs font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    {b.coverDataUri && (
                      <img
                        src={b.coverDataUri}
                        alt=""
                        className="h-10 w-7 object-cover rounded border border-gray-200 shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{b.title}</p>
                      <p className={`text-[11px] font-bold ${b.isFreeEbook ? "text-emerald-600" : "text-[#F97316]"}`}>
                        {b.isFreeEbook ? "PDF GRATUIT" : `${b.price} Dh`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveBook(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                        title="Monter"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveBook(idx, 1)}
                        disabled={idx === selectedBooks.length - 1}
                        className="p-1 rounded hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                        title="Descendre"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedBooks((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 rounded text-red-500 hover:bg-red-50 cursor-pointer"
                        title="Retirer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Bascule source : Annonces en vente vs Ebooks PDF Gratuits */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
              <div className="inline-flex rounded-xl bg-gray-100 p-1">
                <button
                  type="button"
                  onClick={() => setSourceTab("listings")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    sourceTab === "listings" ? "bg-white text-[#6D28D9] shadow-xs" : "text-gray-600"
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Annonces du site
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab("ebooks")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    sourceTab === "ebooks" ? "bg-white text-emerald-700 shadow-xs" : "text-gray-600"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Ebooks PDF Gratuits ({ebooks.length})
                </button>
              </div>
              {sourceTab === "ebooks" && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleQuickScanEbooks}
                    disabled={scanningEbooks}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                  >
                    {scanningEbooks ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderSearch className="h-3.5 w-3.5" />}
                    Scanner storage/app/ebooks
                  </button>
                </div>
              )}
            </div>

            {sourceTab === "listings" ? (
              <>
                {/* Recherche annonces */}
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Rechercher par titre ou ISBN..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:border-[#6D28D9]"
                    />
                  </div>
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#6D28D9]"
                  >
                    <option value="">Toutes catégories</option>
                    {FLAT_CATEGORIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyPromo}
                      onChange={(e) => setOnlyPromo(e.target.checked)}
                      className="accent-[#F97316]"
                    />
                    Promos uniquement
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
                  {loadingList ? (
                    <div className="col-span-2 py-8 flex items-center justify-center text-gray-400 text-sm gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" /> Chargement des annonces…
                    </div>
                  ) : filteredResults.length === 0 ? (
                    <div className="col-span-2 py-8 text-center text-sm text-gray-400">
                      Aucune annonce trouvée pour ces filtres.
                    </div>
                  ) : (
                    filteredResults.map((item) => {
                      const selected = selectedBooks.some((b) => !b.isFreeEbook && b.id === item.id);
                      const cover = resolveListingCover(item);
                      const price = Number(item.discount_price || item.price || 0);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleBook(item)}
                          className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            selected
                              ? "border-[#6D28D9] bg-purple-50"
                              : "border-gray-200 hover:border-purple-200 bg-white"
                          }`}
                        >
                          {cover ? (
                            <img
                              src={cover}
                              alt=""
                              className="h-12 w-9 object-cover rounded border border-gray-200 shrink-0"
                            />
                          ) : (
                            <div className="h-12 w-9 rounded bg-purple-100 shrink-0" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                            <p className="text-[11px] font-bold text-[#F97316]">{price} Dh</p>
                          </div>
                          <span
                            className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${
                              selected ? "bg-[#6D28D9] text-white" : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {selected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="relative">
                  <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filtrer les ebooks PDF gratuits..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
                  {loadingEbooks ? (
                    <div className="col-span-2 py-8 flex items-center justify-center text-gray-400 text-sm gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" /> Chargement des ebooks…
                    </div>
                  ) : ebooks.length === 0 ? (
                    <div className="col-span-2 py-8 text-center text-sm text-gray-500 space-y-2">
                      <p>Aucun ebook importé pour le moment.</p>
                      <Link
                        href="/admin/ebooks"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6D28D9] hover:underline"
                      >
                        Ouvrir le gestionnaire d&apos;Ebooks PDF (scan & extraction couverture) →
                      </Link>
                    </div>
                  ) : (
                    ebooks
                      .filter((eb) => {
                        if (!searchTerm.trim()) return true;
                        const q = searchTerm.toLowerCase();
                        return (
                          eb.title.toLowerCase().includes(q) ||
                          (eb.author || "").toLowerCase().includes(q)
                        );
                      })
                      .map((eb) => {
                        const selected = selectedBooks.some((b) => b.isFreeEbook && b.id === eb.id);
                        const cover = resolveEbookCoverUrl(eb);
                        return (
                          <button
                            key={eb.id}
                            type="button"
                            onClick={() => toggleEbook(eb)}
                            className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              selected
                                ? "border-emerald-600 bg-emerald-50"
                                : "border-gray-200 hover:border-emerald-200 bg-white"
                            }`}
                          >
                            {cover ? (
                              <img
                                src={cover}
                                alt=""
                                className="h-12 w-9 object-cover rounded border border-gray-200 shrink-0"
                              />
                            ) : (
                              <div className="h-12 w-9 rounded bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                <FileText className="h-4 w-4" />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{eb.title}</p>
                              <p className="text-[11px] font-bold text-emerald-700 truncate">
                                PDF Gratuit {eb.page_count ? `• ${eb.page_count} p.` : ""} {formatFileSize(eb.file_size) ? `• ${formatFileSize(eb.file_size)}` : ""}
                              </p>
                            </div>
                            <span
                              className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${
                                selected ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-500"
                              }`}
                            >
                              {selected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                            </span>
                          </button>
                        );
                      })
                  )}
                </div>
              </>
            )}
          </section>
        </div>

        {/* Colonne droite : Aperçu Live + Textes & Commentaire à insérer */}
        <div className="xl:col-span-5 space-y-5">
          <section className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm flex flex-col items-center">
            <div className="w-full flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                <Eye className="h-4 w-4 text-[#6D28D9]" />
                <span>Aperçu ({formatSpec.width}×{formatSpec.height})</span>
              </div>
              {format === "story" && (
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSafeGuides}
                    onChange={(e) => setShowSafeGuides(e.target.checked)}
                    className="accent-[#6D28D9]"
                  />
                  Repères Story (180/240px)
                </label>
              )}
            </div>

            <div
              className="rounded-2xl overflow-hidden border border-gray-200 shadow-lg bg-slate-900"
              style={{ width: previewWidth, height: previewHeight }}
            >
              <iframe
                title="Aperçu affiche LivreZone"
                srcDoc={previewHtml}
                style={{
                  width: formatSpec.width,
                  height: formatSpec.height,
                  transform: `scale(${scale})`,
                  transformOrigin: "top left",
                  border: 0,
                  pointerEvents: "none",
                }}
              />
            </div>

            {mode === "carousel" && (
              <div className="w-full mt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={() => setCarouselSlideIndex((prev) => Math.max(0, prev - 1))}
                    disabled={safeSlideIndex === 0}
                    className="p-1.5 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer"
                    title="Slide précédente"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <div className="text-center min-w-0">
                    <p className="text-xs font-black text-slate-900 truncate">
                      Slide {safeSlideIndex + 1} / {carouselSlides.length} — {activeCarouselSlide?.label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCarouselSlideIndex((prev) => Math.min(carouselSlides.length - 1, prev + 1))
                    }
                    disabled={safeSlideIndex >= carouselSlides.length - 1}
                    className="p-1.5 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer"
                    title="Slide suivante"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 justify-center">
                  {carouselSlides.map((s) => (
                    <button
                      key={s.index}
                      type="button"
                      onClick={() => setCarouselSlideIndex(s.index)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        s.index === safeSlideIndex
                          ? "bg-[#6D28D9] text-white border-[#6D28D9]"
                          : "bg-white text-slate-600 border-gray-200 hover:border-purple-300"
                      }`}
                    >
                      {s.kind === "cover"
                        ? "1. Couv."
                        : s.kind === "cta"
                          ? `${s.slideNumber}. CTA`
                          : `${s.slideNumber}. #${s.bookRank}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="w-full grid grid-cols-3 gap-2 mt-4">
              <button
                type="button"
                onClick={() => handleShareNetwork("facebook")}
                disabled={Boolean(sharingTarget) || effectiveBooks.length === 0}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                <svg className="h-4 w-4 fill-current shrink-0" viewBox="0 0 24 24">
                  <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c4.56-.93 8-4.96 8-9.75z" />
                </svg>
                <span>Facebook</span>
              </button>
              <button
                type="button"
                onClick={() => handleShareNetwork("whatsapp")}
                disabled={Boolean(sharingTarget) || effectiveBooks.length === 0}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => handleShareNetwork("instagram")}
                disabled={Boolean(sharingTarget) || effectiveBooks.length === 0}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#833AB4] via-[#E1306C] to-[#F77737] hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
                <span>Instagram</span>
              </button>
            </div>
          </section>

          <section className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                4. Texte & Commentaire à insérer
              </h2>
              <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
                {(["facebook", "instagram", "linkedin", "whatsapp"] as SocialNetwork[]).map((net) => (
                  <button
                    key={net}
                    type="button"
                    onClick={() => {
                      setNetwork(net);
                      setPostTextOverride(null);
                      setFirstCommentOverride(null);
                      rerollCommentSeed();
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition-all cursor-pointer ${
                      network === net ? "bg-white text-[#6D28D9] shadow-sm" : "text-gray-500"
                    }`}
                  >
                    {net}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-gray-600">
                  Descriptif du post (sans lien pour éviter la pénalité Facebook)
                </label>
                <button
                  type="button"
                  onClick={() => copyText(postText, "Descriptif")}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#6D28D9] hover:underline cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" /> Copier
                </button>
              </div>
              <textarea
                rows={7}
                value={postText}
                onChange={(e) => setPostTextOverride(e.target.value)}
                className="w-full rounded-xl border border-gray-200 p-3 text-xs leading-relaxed focus:outline-none focus:border-[#6D28D9]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-gray-600">
                  Commentaire à épingler (lien individuel de chaque livre)
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFirstCommentOverride(null);
                      rerollCommentSeed();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-[#6D28D9] cursor-pointer"
                    title="Tirer au hasard une autre accroche"
                  >
                    <RefreshCw className="h-3 w-3" /> Autre phrase
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(firstComment, "Commentaire")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#F97316] hover:underline cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copier
                  </button>
                </div>
              </div>
              <textarea
                rows={5}
                value={firstComment}
                onChange={(e) => setFirstCommentOverride(e.target.value)}
                className="w-full rounded-xl border border-gray-200 p-3 text-xs leading-relaxed focus:outline-none focus:border-[#F97316]"
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
