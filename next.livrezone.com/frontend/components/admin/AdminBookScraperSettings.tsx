"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Server,
  Trash2,
} from "lucide-react";
import {
  getScraperSettings,
  updateScraperSettings,
  type ScraperHealth,
  type ScraperSettingsPayload,
  type ScraperSourceConfig,
} from "@/lib/admin-books-api";
import { getApiErrorMessage } from "@/lib/api-error";
import { useToast } from "@/components/Toast";

interface EditableSource extends ScraperSourceConfig {
  headersJson: string;
  selectorsJson: string;
}

function toEditableSource(src: ScraperSourceConfig): EditableSource {
  return {
    ...src,
    api_key: "",
    clear_api_key: false,
    headersJson: JSON.stringify(src.headers ?? {}, null, 2),
    selectorsJson: JSON.stringify(src.selectors ?? {}, null, 2),
  };
}

export default function AdminBookScraperSettings() {
  const { success, error: toastError } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState<ScraperHealth | null>(null);
  const [settings, setSettings] = useState<ScraperSettingsPayload | null>(null);

  const [googleKey, setGoogleKey] = useState("");
  const [clearGoogleKey, setClearGoogleKey] = useState(false);
  const [geminiKey, setGeminiKey] = useState("");
  const [clearGeminiKey, setClearGeminiKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [timeoutSeconds, setTimeoutSeconds] = useState(15);
  const [sources, setSources] = useState<EditableSource[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getScraperSettings();
      setHealth(res.health);
      setSettings(res.settings);
      setGeminiModel(res.settings.gemini_model || "gemini-2.5-flash");
      setTimeoutSeconds(res.settings.timeout_seconds || 15);
      setSources((res.settings.sources || []).map(toEditableSource));
      setGoogleKey("");
      setGeminiKey("");
      setClearGoogleKey(false);
      setClearGeminiKey(false);
    } catch (err) {
      toastError(getApiErrorMessage(err, "Impossible de charger les paramètres du scraper."));
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const moveSource = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sources.length) return;
    setSources((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy.map((item, idx) => ({ ...item, priority: (idx + 1) * 10 }));
    });
  };

  const addCustomSource = () => {
    const nextIdx = sources.length + 1;
    setSources((prev) => [
      ...prev,
      {
        id: `custom_${Date.now().toString().slice(-4)}`,
        name: `Source personnalisée ${nextIdx}`,
        enabled: true,
        priority: nextIdx * 10,
        type: "custom_json",
        url_template: "https://exemple.com/api/books?isbn={isbn}",
        has_api_key: false,
        api_key_masked: null,
        api_key: "",
        clear_api_key: false,
        headers: {},
        selectors: {
          title: "title",
          authors: "authors",
          publisher: "publisher",
          publication_date: "publishedDate",
          description: "description",
          page_count: "pageCount",
          language: "language",
          cover_url: "coverUrl",
        },
        headersJson: "{}",
        selectorsJson: JSON.stringify(
          {
            title: "title",
            authors: "authors",
            publisher: "publisher",
            publication_date: "publishedDate",
            description: "description",
            page_count: "pageCount",
            language: "language",
            cover_url: "coverUrl",
          },
          null,
          2,
        ),
      },
    ]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const formattedSources = [];
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        let parsedHeaders: Record<string, string> = {};
        let parsedSelectors: Record<string, string> = {};
        try {
          parsedHeaders = JSON.parse(s.headersJson || "{}");
        } catch {
          toastError(`Headers JSON invalides pour la source "${s.name || s.id}".`);
          setSaving(false);
          return;
        }
        try {
          parsedSelectors = JSON.parse(s.selectorsJson || "{}");
        } catch {
          toastError(`Sélecteurs JSON invalides pour la source "${s.name || s.id}".`);
          setSaving(false);
          return;
        }
        formattedSources.push({
          id: s.id,
          name: s.name,
          enabled: s.enabled,
          priority: (i + 1) * 10,
          type: s.type === ("builtin" as string) ? "native" : s.type,
          url_template: s.url_template || null,
          api_key: s.api_key?.trim() || undefined,
          clear_api_key: s.clear_api_key || false,
          headers: parsedHeaders,
          selectors: parsedSelectors,
        });
      }

      const res = await updateScraperSettings({
        google_books_api_key: googleKey.trim() || undefined,
        clear_google_books_api_key: clearGoogleKey,
        gemini_api_key: geminiKey.trim() || undefined,
        clear_gemini_api_key: clearGeminiKey,
        gemini_model: geminiModel.trim() || "gemini-2.5-flash",
        timeout_seconds: timeoutSeconds,
        sources: formattedSources,
      });

      setHealth(res.health);
      setSettings(res.settings);
      setSources((res.settings.sources || []).map(toEditableSource));
      setGoogleKey("");
      setGeminiKey("");
      setClearGoogleKey(false);
      setClearGeminiKey(false);
      success(res.message || "Paramètres enregistrés.");
    } catch (err) {
      toastError(getApiErrorMessage(err, "Erreur lors de l'enregistrement des paramètres."));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-10 flex items-center justify-center gap-3 text-gray-500">
        <Loader2 className="h-5 w-5 animate-spin text-[#F97316]" />
        Chargement de la configuration du scraper...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Santé du microservice Docker */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`p-2.5 rounded-xl ${
              health?.ok ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"
            }`}
          >
            {health?.ok ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-black text-gray-900 text-sm">
                Microservice Docker Python (book-scraper)
              </h2>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  health?.ok ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                }`}
              >
                {health?.ok ? "En ligne" : "Hors ligne"}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Endpoint interne : <code className="font-mono">{settings?.service_url}</code> —{" "}
              {health?.message} · Token interne :{" "}
              {settings?.has_internal_token ? "configuré" : "non configuré"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Tester la connexion
        </button>
      </div>

      {/* Tokens & Clés API */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
          <KeyRound className="h-5 w-5 text-[#F97316]" />
          <h3 className="font-black text-gray-900">Clés API & Modèle IA</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Google Books API Key */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-gray-700">
                Clé API Google Books (GOOGLE_BOOKS_API_KEY)
              </label>
              {settings?.has_google_books_api_key && (
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  Enregistrée : {settings.google_books_api_key_masked}
                </span>
              )}
            </div>
            <input
              type="password"
              autoComplete="off"
              value={googleKey}
              onChange={(e) => {
                setGoogleKey(e.target.value);
                if (e.target.value) setClearGoogleKey(false);
              }}
              placeholder={
                settings?.has_google_books_api_key
                  ? "Laisser vide pour conserver la clé actuelle"
                  : "AIza..."
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
            />
            {settings?.has_google_books_api_key && (
              <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={clearGoogleKey}
                  onChange={(e) => {
                    setClearGoogleKey(e.target.checked);
                    if (e.target.checked) setGoogleKey("");
                  }}
                />
                Supprimer la clé Google Books enregistrée
              </label>
            )}
          </div>

          {/* Gemini API Key */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-gray-700">
                Clé API Gemini (Classification IA)
              </label>
              {settings?.has_gemini_api_key && (
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  Enregistrée : {settings.gemini_api_key_masked}
                </span>
              )}
            </div>
            <input
              type="password"
              autoComplete="off"
              value={geminiKey}
              onChange={(e) => {
                setGeminiKey(e.target.value);
                if (e.target.value) setClearGeminiKey(false);
              }}
              placeholder={
                settings?.has_gemini_api_key
                  ? "Laisser vide pour conserver la clé actuelle"
                  : "AIza..."
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
            />
            {settings?.has_gemini_api_key && (
              <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={clearGeminiKey}
                  onChange={(e) => {
                    setClearGeminiKey(e.target.checked);
                    if (e.target.checked) setGeminiKey("");
                  }}
                />
                Supprimer la clé Gemini enregistrée
              </label>
            )}
          </div>

          {/* Modèle Gemini */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-700">Modèle Gemini</label>
            <input
              type="text"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              placeholder="gemini-2.5-flash"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
            />
            <p className="text-[11px] text-gray-500">
              Ex. <code className="font-mono">gemini-2.5-flash</code> ou{" "}
              <code className="font-mono">gemini-3.6-flash</code>
            </p>
          </div>

          {/* Timeout */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-700">
              Timeout par requête source (secondes)
            </label>
            <input
              type="number"
              min={3}
              max={45}
              value={timeoutSeconds}
              onChange={(e) => setTimeoutSeconds(Number(e.target.value) || 15)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-orange-500/20 focus:border-[#F97316] outline-none"
            />
          </div>
        </div>
      </div>

      {/* Sources de scraping */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-[#F97316]" />
            <div>
              <h3 className="font-black text-gray-900">Sources de recherche & ordre de priorité</h3>
              <p className="text-xs text-gray-500">
                La priorité détermine l’ordre de fusion des métadonnées. Vous pouvez ajouter des
                sources HTTP JSON/HTML publiques personnalisées.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={addCustomSource}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-50 text-[#EA580C] text-xs font-bold hover:bg-orange-100 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Ajouter une source perso
          </button>
        </div>

        <div className="space-y-3">
          {sources.map((src, idx) => (
            <div
              key={`${src.id}-${idx}`}
              className="rounded-xl border border-gray-200 p-4 space-y-3 bg-gray-50/50"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={src.enabled}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setSources((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, enabled: val } : item)),
                      );
                    }}
                    className="h-4 w-4 accent-[#F97316] cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-sm text-gray-900">{src.name || src.id}</span>
                    <span className="ml-2 text-[11px] font-mono px-2 py-0.5 rounded bg-gray-200 text-gray-700">
                      {src.type} · #{src.id}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveSource(idx, -1)}
                    className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                    title="Monter en priorité"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sources.length - 1}
                    onClick={() => moveSource(idx, 1)}
                    className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                    title="Descendre en priorité"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  {src.type !== "native" && (
                    <button
                      type="button"
                      onClick={() =>
                        setSources((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Supprimer cette source"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {src.type !== "native" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-gray-200/70">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">Nom</label>
                    <input
                      type="text"
                      value={src.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSources((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: val } : item)),
                        );
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">Type</label>
                    <select
                      value={src.type}
                      onChange={(e) => {
                        const val = e.target.value as "custom_json" | "custom_html";
                        setSources((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, type: val } : item)),
                        );
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs"
                    >
                      <option value="custom_json">custom_json (chemins JSON)</option>
                      <option value="custom_html">custom_html (sélecteurs CSS)</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">
                      URL Template (variables : {"{isbn}"}, {"{isbn13}"}, {"{isbn10}"}, {"{title}"}, {"{author}"})
                    </label>
                    <input
                      type="text"
                      value={src.url_template || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSources((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, url_template: val } : item)),
                        );
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">
                      Token / Bearer API optionnel{" "}
                      {src.has_api_key ? `(${src.api_key_masked})` : ""}
                    </label>
                    <input
                      type="password"
                      value={src.api_key || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSources((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, api_key: val } : item)),
                        );
                      }}
                      placeholder={src.has_api_key ? "Laisser vide pour conserver" : "Optionnel"}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">
                      Headers HTTP (JSON)
                    </label>
                    <textarea
                      rows={2}
                      value={src.headersJson}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSources((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, headersJson: val } : item)),
                        );
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">
                      Sélecteurs JSON/CSS (ex. <code className="font-mono">cover_url: &quot;.image img@src&quot;</code>)
                    </label>
                    <textarea
                      rows={4}
                      value={src.selectorsJson}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSources((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, selectorsJson: val } : item)),
                        );
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#F97316] text-white font-black text-sm shadow-lg shadow-orange-500/20 hover:bg-[#EA580C] disabled:opacity-60 cursor-pointer"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Enregistrer la configuration
        </button>
      </div>
    </form>
  );
}
