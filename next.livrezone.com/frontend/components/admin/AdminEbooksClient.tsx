"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderSearch,
  ImagePlus,
  Loader2,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import api from "@/lib/axios";
import { useToast } from "@/components/Toast";
import { CATEGORIES } from "@/lib/reference-data";
import {
  ebookPublicUrl,
  formatFileSize,
  languageLabel,
  resolveEbookCoverUrl,
  type EbookItem,
} from "@/lib/ebooks-api";
import { renderPdfPageToImageBlob } from "@/lib/pdf-cover-extractor";

interface EbooksStats {
  total: number;
  published: number;
  missing_covers: number;
  total_downloads: number;
  scan_folder: string;
}

const FLAT_CATEGORIES = CATEGORIES.flatMap((fam) => [
  { code: fam.code, name: fam.name },
  ...(fam.children ?? []).map((c) => ({ code: c.code, name: `${fam.name} — ${c.name}` })),
]);

export default function AdminEbooksClient() {
  const { success, error: toastError } = useToast();

  const [ebooks, setEbooks] = useState<EbookItem[]>([]);
  const [stats, setStats] = useState<EbooksStats>({
    total: 0,
    published: 0,
    missing_covers: 0,
    total_downloads: 0,
    scan_folder: "storage/app/ebooks",
  });
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [extractProgress, setExtractProgress] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft" | "missing_cover">("all");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Modal upload PDF direct
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadPdfFile, setUploadPdfFile] = useState<File | null>(null);
  const [uploadCoverFile, setUploadCoverFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadAuthor, setUploadAuthor] = useState("");
  const [uploadCategory, setUploadCategory] = useState("ROMANS");
  const [uploadLanguage, setUploadLanguage] = useState("fr");
  const [uploadLicense, setUploadLicense] = useState("Domaine public — Libre de droit");
  const [uploading, setUploading] = useState(false);

  // Modal édition ebook + extraction couverture page N
  const [editing, setEditing] = useState<EbookItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editLanguage, setEditLanguage] = useState("fr");
  const [editLicense, setEditLicense] = useState("");
  const [editPages, setEditPages] = useState("");
  const [editPublished, setEditPublished] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [extractPageNum, setExtractPageNum] = useState(1);
  const [extractingOne, setExtractingOne] = useState(false);

  const loadEbooks = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/ebooks");
      setEbooks(Array.isArray(data?.data) ? data.data : []);
      if (data?.stats) setStats(data.stats);
    } catch {
      toastError("Impossible de charger la liste des ebooks.");
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get("/admin/ebooks");
        if (!cancelled) {
          setEbooks(Array.isArray(data?.data) ? data.data : []);
          if (data?.stats) setStats(data.stats);
        }
      } catch {
        if (!cancelled) toastError("Impossible de charger la liste des ebooks.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [toastError]);

  const extractAndUploadCover = useCallback(
    async (ebook: EbookItem, pageNum = 1): Promise<EbookItem | null> => {
      const pdfRes = await api.get(`/admin/ebooks/${ebook.id}/pdf`, {
        responseType: "arraybuffer",
      });
      const { blob, pageCount } = await renderPdfPageToImageBlob(
        pdfRes.data as ArrayBuffer,
        pageNum,
        720,
      );

      const form = new FormData();
      form.append("cover", blob, `${ebook.slug}-p${pageNum}.png`);
      const coverRes = await api.post(`/admin/ebooks/${ebook.id}/cover`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      let updated: EbookItem = coverRes.data?.data ?? ebook;
      if (pageCount && updated.page_count !== pageCount) {
        const metaRes = await api.post(`/admin/ebooks/${ebook.id}`, {
          page_count: pageCount,
        });
        updated = metaRes.data?.data ?? updated;
      }
      return updated;
    },
    [],
  );

  const runBatchCoverExtraction = useCallback(
    async (targets: EbookItem[]) => {
      const candidates = targets.filter((e) => !e.cover_path && e.file_exists !== false);
      if (candidates.length === 0) return 0;

      let doneCount = 0;
      for (let i = 0; i < candidates.length; i++) {
        const item = candidates[i];
        setExtractProgress(`Extraction couverture ${i + 1}/${candidates.length} : ${item.title}`);
        try {
          await extractAndUploadCover(item, 1);
          doneCount++;
        } catch {
          // On poursuit sur les suivants même si un PDF est chiffré/corrompu
        }
      }
      setExtractProgress(null);
      return doneCount;
    },
    [extractAndUploadCover],
  );

  const handleScanFolder = async () => {
    setScanning(true);
    try {
      const { data } = await api.post("/admin/ebooks/scan");
      const rows: EbookItem[] = Array.isArray(data?.ebooks) ? data.ebooks : [];
      setEbooks(rows);

      const missing = rows.filter((e) => !e.cover_path && e.file_exists !== false);
      let autoExtracted = 0;
      if (missing.length > 0) {
        autoExtracted = await runBatchCoverExtraction(missing);
      }

      await loadEbooks();
      success(
        `Scan terminé : ${data?.scanned_files ?? 0} PDF trouvés • ${data?.created ?? 0} nouveaux • ${(data?.covers_imported ?? 0) + autoExtracted} couvertures générées.`,
      );
    } catch {
      toastError("Échec du scan du dossier storage/app/ebooks.");
    } finally {
      setScanning(false);
    }
  };

  const handleExtractMissingOnly = async () => {
    const missing = ebooks.filter((e) => !e.cover_path && e.file_exists !== false);
    if (missing.length === 0) {
      success("Tous les ebooks ont déjà une couverture !");
      return;
    }
    const count = await runBatchCoverExtraction(missing);
    await loadEbooks();
    success(`${count}/${missing.length} couvertures extraites depuis la page 1.`);
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadPdfFile) {
      toastError("Sélectionnez un fichier PDF.");
      return;
    }
    setUploading(true);
    try {
      let coverBlobToSend: Blob | File | null = uploadCoverFile;
      let coverFilename = uploadCoverFile?.name || "cover.png";

      if (!coverBlobToSend) {
        try {
          const buf = await uploadPdfFile.arrayBuffer();
          const rendered = await renderPdfPageToImageBlob(buf, 1, 720);
          coverBlobToSend = rendered.blob;
          coverFilename = "cover-p1.png";
        } catch {
          // Couverture optionnelle si PDF protégé
        }
      }

      const form = new FormData();
      form.append("pdf", uploadPdfFile);
      if (coverBlobToSend) form.append("cover", coverBlobToSend, coverFilename);
      if (uploadTitle.trim()) form.append("title", uploadTitle.trim());
      if (uploadAuthor.trim()) form.append("author", uploadAuthor.trim());
      if (uploadCategory) form.append("category_code", uploadCategory);
      if (uploadLanguage) form.append("language", uploadLanguage);
      if (uploadLicense.trim()) form.append("license", uploadLicense.trim());
      form.append("is_published", "1");

      await api.post("/admin/ebooks/upload", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setUploadOpen(false);
      setUploadPdfFile(null);
      setUploadCoverFile(null);
      setUploadTitle("");
      setUploadAuthor("");
      await loadEbooks();
      success("Ebook PDF importé et publié avec couverture !");
    } catch {
      toastError("Impossible d'importer le fichier PDF.");
    } finally {
      setUploading(false);
    }
  };

  const openEditModal = (eb: EbookItem) => {
    setEditing(eb);
    setEditTitle(eb.title);
    setEditAuthor(eb.author || "");
    setEditSlug(eb.slug);
    setEditDesc(eb.description || "");
    setEditCategory(eb.category_code || "");
    setEditLanguage(eb.language || "fr");
    setEditLicense(eb.license || "Domaine public — Libre de droit");
    setEditPages(eb.page_count ? String(eb.page_count) : "");
    setEditPublished(eb.is_published);
    setExtractPageNum(1);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    try {
      await api.post(`/admin/ebooks/${editing.id}`, {
        title: editTitle,
        author: editAuthor || null,
        slug: editSlug,
        description: editDesc || null,
        category_code: editCategory || null,
        language: editLanguage,
        license: editLicense,
        page_count: editPages ? Number(editPages) : null,
        is_published: editPublished,
      });
      setEditing(null);
      await loadEbooks();
      success("Fiche ebook enregistrée.");
    } catch {
      toastError("Erreur lors de l'enregistrement de la fiche ebook.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExtractSpecificPage = async () => {
    if (!editing) return;
    setExtractingOne(true);
    try {
      const updated = await extractAndUploadCover(editing, extractPageNum);
      if (updated) setEditing(updated);
      await loadEbooks();
      success(`Couverture extraite depuis la page ${extractPageNum} !`);
    } catch {
      toastError("Impossible d'extraire cette page du PDF.");
    } finally {
      setExtractingOne(false);
    }
  };

  const handleUploadCustomCover = async (file: File | undefined) => {
    if (!editing || !file) return;
    setExtractingOne(true);
    try {
      const form = new FormData();
      form.append("cover", file);
      const { data } = await api.post(`/admin/ebooks/${editing.id}/cover`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (data?.data) setEditing(data.data);
      await loadEbooks();
      success("Couverture personnalisée enregistrée !");
    } catch {
      toastError("Échec de l'envoi de l'image de couverture.");
    } finally {
      setExtractingOne(false);
    }
  };

  const handleTogglePublished = async (eb: EbookItem) => {
    try {
      await api.post(`/admin/ebooks/${eb.id}`, { is_published: !eb.is_published });
      await loadEbooks();
      success(eb.is_published ? "Ebook masqué du catalogue public." : "Ebook publié !");
    } catch {
      toastError("Erreur lors du changement de statut.");
    }
  };

  const handleDelete = async (eb: EbookItem) => {
    const confirmed = window.confirm(
      `Supprimer la fiche « ${eb.title} » du catalogue ? (Le fichier PDF sur disque sera conservé.)`,
    );
    if (!confirmed) return;
    try {
      await api.post(`/admin/ebooks/${eb.id}/delete`, { delete_file: false });
      await loadEbooks();
      success("Fiche ebook supprimée.");
    } catch {
      toastError("Impossible de supprimer cet ebook.");
    }
  };

  const copyLink = async (slug: string) => {
    const url = ebookPublicUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((prev) => (prev === slug ? null : prev)), 2000);
      success("Lien de téléchargement copié (à coller en commentaire Facebook) !");
    } catch {
      toastError("Impossible de copier le lien.");
    }
  };

  const filtered = ebooks.filter((eb) => {
    if (statusFilter === "published" && !eb.is_published) return false;
    if (statusFilter === "draft" && eb.is_published) return false;
    if (statusFilter === "missing_cover" && eb.cover_path) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      eb.title.toLowerCase().includes(q) ||
      (eb.author || "").toLowerCase().includes(q) ||
      eb.file_name.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <FileText className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">Ebooks PDF Gratuits (Libres de Droit)</h1>
            <p className="text-xs text-gray-500">
              Dossier scanné :{" "}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono">
                {stats.scan_folder}
              </code>{" "}
              (accessible en SMB : <code className="font-mono">\\192.168.1.202\api-next.livrezone.com\storage\app\ebooks</code>)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 bg-white border border-gray-200 hover:border-purple-300 text-slate-800 font-bold text-sm px-4 py-2.5 rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Upload className="h-4 w-4 text-[#6D28D9]" />
            <span>Importer un PDF</span>
          </button>

          {stats.missing_covers > 0 && (
            <button
              type="button"
              onClick={handleExtractMissingOnly}
              disabled={Boolean(extractProgress) || scanning}
              className="inline-flex items-center gap-2 bg-purple-50 border border-purple-200 hover:bg-purple-100 text-[#6D28D9] disabled:opacity-50 font-bold text-sm px-4 py-2.5 rounded-xl transition-all cursor-pointer"
            >
              <Wand2 className="h-4 w-4" />
              <span>Extraire couvertures ({stats.missing_covers})</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleScanFolder}
            disabled={scanning || Boolean(extractProgress)}
            className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-sm px-5 py-2.5 rounded-xl shadow-md transition-all cursor-pointer"
          >
            {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderSearch className="h-4 w-4" />}
            <span>{scanning ? "Scan en cours…" : "Scanner le dossier"}</span>
          </button>
        </div>
      </div>

      {extractProgress && (
        <div className="flex items-center gap-3 rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-sm font-semibold text-[#6D28D9]">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>{extractProgress}</span>
        </div>
      )}

      {/* Statistiques */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="text-xs font-bold text-gray-500">Ebooks scannés</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="text-xs font-bold text-gray-500">Publiés en ligne</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">{stats.published}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="text-xs font-bold text-gray-500">Sans couverture</div>
          <div className="text-2xl font-black text-[#F97316] mt-1">{stats.missing_covers}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="text-xs font-bold text-gray-500">Téléchargements</div>
          <div className="text-2xl font-black text-[#6D28D9] mt-1">{stats.total_downloads}</div>
        </div>
      </div>

      {/* Filtres */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Rechercher par titre, auteur ou nom du PDF..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:border-[#6D28D9]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5 bg-gray-100 p-1 rounded-xl">
          {[
            { key: "all", label: "Tous" },
            { key: "published", label: "Publiés" },
            { key: "draft", label: "Masqués" },
            { key: "missing_cover", label: "Sans couverture" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key as typeof statusFilter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                statusFilter === f.key ? "bg-white text-[#6D28D9] shadow-xs" : "text-gray-600"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <Link
          href="/ebooks"
          target="_blank"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6D28D9] hover:underline px-2"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Voir le catalogue public /ebooks
        </Link>
      </div>

      {/* Liste */}
      {loading ? (
        <div className="bg-white border border-gray-200 rounded-2xl p-12 flex items-center justify-center gap-2 text-gray-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#6D28D9]" />
          <span>Chargement des ebooks…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center space-y-3">
          <FileText className="h-10 w-10 text-emerald-500 mx-auto" />
          <h2 className="text-base font-black text-slate-900">Aucun ebook trouvé</h2>
          <p className="text-sm text-gray-500 max-w-lg mx-auto">
            Déposez vos fichiers <code className="font-mono">.pdf</code> (libres de droit) dans{" "}
            <code className="font-mono">storage/app/ebooks</code> puis cliquez sur{" "}
            <strong>Scanner le dossier</strong>, ou cliquez sur <strong>Importer un PDF</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((eb) => {
            const cover = resolveEbookCoverUrl(eb);
            return (
              <div
                key={eb.id}
                className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs flex gap-4"
              >
                <div className="w-24 h-34 rounded-xl overflow-hidden border border-gray-200 bg-slate-50 shrink-0 relative flex items-center justify-center">
                  {cover ? (
                    <img src={cover} alt={eb.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-center p-2 text-gray-400">
                      <FileText className="h-7 w-7 mx-auto mb-1 text-emerald-600" />
                      <span className="text-[10px] font-bold block">Pas de couverture</span>
                    </div>
                  )}
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black">
                    PDF
                  </span>
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-black text-slate-900 line-clamp-2">{eb.title}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                          eb.is_published
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {eb.is_published ? "Publié" : "Masqué"}
                      </span>
                    </div>
                    {eb.author && (
                      <p className="text-xs font-semibold text-gray-600 truncate mt-0.5">{eb.author}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] font-semibold text-gray-500">
                      <span>{languageLabel(eb.language)}</span>
                      {eb.page_count ? <span>• {eb.page_count} pages</span> : null}
                      {formatFileSize(eb.file_size) ? <span>• {formatFileSize(eb.file_size)}</span> : null}
                      <span className="inline-flex items-center gap-1 text-[#6D28D9]">
                        • <Download className="h-3 w-3" /> {eb.downloads_count}
                      </span>
                    </div>
                    {eb.file_exists === false && (
                      <p className="text-[11px] font-bold text-red-600 mt-1">
                        ⚠️ Fichier absent sur disque ({eb.file_path})
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100">
                    <Link
                      href={`/admin/marketing?ebook=${encodeURIComponent(eb.slug)}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#6D28D9] text-white text-[11px] font-bold hover:bg-purple-800"
                    >
                      <Sparkles className="h-3 w-3" />
                      Affiche Facebook
                    </Link>

                    <button
                      type="button"
                      onClick={() => copyLink(eb.slug)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-50 text-[#EA580C] border border-orange-200 text-[11px] font-bold hover:bg-orange-100 cursor-pointer"
                    >
                      {copiedSlug === eb.slug ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      Lien
                    </button>

                    <Link
                      href={`/ebooks/${eb.slug}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-[11px] font-bold hover:bg-gray-50"
                      title="Voir la page de téléchargement"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => openEditModal(eb)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-[11px] font-bold hover:bg-gray-50 cursor-pointer"
                      title="Éditer & couverture"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTogglePublished(eb)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-[11px] font-bold hover:bg-gray-50 cursor-pointer"
                      title={eb.is_published ? "Masquer" : "Publier"}
                    >
                      {eb.is_published ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(eb)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-red-200 text-red-600 text-[11px] font-bold hover:bg-red-50 cursor-pointer"
                      title="Supprimer la fiche"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Upload PDF */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleUploadPdf}
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900">Importer un Ebook PDF Gratuit</h2>
              <button type="button" onClick={() => setUploadOpen(false)} className="text-gray-400 hover:text-black cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Fichier PDF *</label>
              <input
                type="file"
                accept="application/pdf,.pdf"
                required
                onChange={(e) => setUploadPdfFile(e.target.files?.[0] || null)}
                className="w-full text-xs border border-gray-200 rounded-xl p-2"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Photo de couverture (optionnelle — sinon la page 1 du PDF est extraite automatiquement)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setUploadCoverFile(e.target.files?.[0] || null)}
                className="w-full text-xs border border-gray-200 rounded-xl p-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Titre (auto si vide)</label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Auteur</label>
                <input
                  type="text"
                  value={uploadAuthor}
                  onChange={(e) => setUploadAuthor(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Catégorie</label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                >
                  <option value="">Non classé</option>
                  {FLAT_CATEGORIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Langue</label>
                <select
                  value={uploadLanguage}
                  onChange={(e) => setUploadLanguage(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                >
                  <option value="fr">Français</option>
                  <option value="ar">Arabe</option>
                  <option value="en">Anglais</option>
                  <option value="es">Espagnol</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Licence</label>
              <input
                type="text"
                value={uploadLicense}
                onChange={(e) => setUploadLicense(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-bold text-gray-700 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black disabled:opacity-50 cursor-pointer"
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                <span>{uploading ? "Import en cours…" : "Importer & Publier"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Édition Ebook + Extraction Couverture */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900">Modifier l&apos;ebook & sa couverture</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-gray-400 hover:text-black cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Bloc couverture */}
            <div className="flex flex-wrap items-center gap-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="w-20 h-28 rounded-lg overflow-hidden border border-gray-200 bg-white shrink-0 flex items-center justify-center">
                {resolveEbookCoverUrl(editing) ? (
                  <img
                    src={resolveEbookCoverUrl(editing)!}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <FileText className="h-7 w-7 text-emerald-600" />
                )}
              </div>
              <div className="flex-1 min-w-[220px] space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Extraire page du PDF :</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={extractPageNum}
                    onChange={(e) => setExtractPageNum(Math.max(1, Number(e.target.value) || 1))}
                    className="w-16 rounded-lg border border-gray-200 px-2 py-1 text-xs font-bold text-center"
                  />
                  <button
                    type="button"
                    onClick={handleExtractSpecificPage}
                    disabled={extractingOne}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#6D28D9] text-white text-xs font-bold hover:bg-purple-800 disabled:opacity-50 cursor-pointer"
                  >
                    {extractingOne ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                    Capturer cette page
                  </button>
                </div>
                <div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-bold text-slate-700 hover:bg-gray-100 cursor-pointer">
                    <ImagePlus className="h-3.5 w-3.5 text-[#F97316]" />
                    <span>Ou importer une image de couverture</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadCustomCover(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Titre *</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Auteur</label>
                <input
                  type="text"
                  value={editAuthor}
                  onChange={(e) => setEditAuthor(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Slug URL (/ebooks/...)</label>
                <input
                  type="text"
                  required
                  value={editSlug}
                  onChange={(e) => setEditSlug(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Pages</label>
                <input
                  type="number"
                  min={1}
                  value={editPages}
                  onChange={(e) => setEditPages(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Catégorie</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                >
                  <option value="">Non classé</option>
                  {FLAT_CATEGORIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Langue</label>
                <select
                  value={editLanguage}
                  onChange={(e) => setEditLanguage(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                >
                  <option value="fr">Français</option>
                  <option value="ar">Arabe</option>
                  <option value="en">Anglais</option>
                  <option value="es">Espagnol</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">Licence</label>
                <input
                  type="text"
                  value={editLicense}
                  onChange={(e) => setEditLicense(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">Résumé / Description</label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editPublished}
                onChange={(e) => setEditPublished(e.target.checked)}
                className="accent-emerald-600 h-4 w-4"
              />
              Publié sur /ebooks et téléchargeable publiquement
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-bold text-gray-700 cursor-pointer"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#6D28D9] hover:bg-purple-800 text-white text-sm font-black disabled:opacity-50 cursor-pointer"
              >
                {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Enregistrer</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
