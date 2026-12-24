"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Download,
  Globe,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import api from "@/lib/axios";

type PeriodDays = 1 | 7 | 14 | 30;

interface RuleStat {
  rule: string;
  count: number;
  share_pct: number;
}

interface SeriesPoint {
  bucket: string;
  requests: number;
  threats: number;
  firewall_events: number;
}

interface CountryStat {
  country: string;
  requests: number;
  threats: number;
}

interface AdminSecurityPayload {
  available: boolean;
  unit?: "hour" | "day";
  period: {
    days: PeriodDays;
    timezone: string;
    from: string;
    to: string;
  };
  generated_at?: string;
  error?: string;
  summary?: {
    total_requests: number;
    page_views: number;
    cached_requests: number;
    cache_hit_pct: number;
    threats: number;
    firewall_events: number;
  };
  by_rule?: RuleStat[];
  series?: SeriesPoint[];
  top_countries?: CountryStat[];
}

const TABS: Array<{ days: PeriodDays; label: string; sublabel: string }> = [
  { days: 1, label: "1 jour", sublabel: "Par heure (depuis minuit)" },
  { days: 7, label: "7 jours", sublabel: "Semaine glissante" },
  { days: 14, label: "14 jours", sublabel: "2 semaines" },
  { days: 30, label: "30 jours", sublabel: "1 mois" },
];

function formatNumber(n: number): string {
  return new Intl.NumberFormat("fr-FR").format(n);
}

function formatBucket(bucket: string, unit: "hour" | "day"): string {
  if (unit === "day") {
    const d = new Date(`${bucket}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return bucket;
    return d.toLocaleDateString("fr-FR", {
      timeZone: "UTC",
      day: "2-digit",
      month: "2-digit",
    });
  }
  const d = new Date(bucket);
  if (Number.isNaN(d.getTime())) return bucket;
  return d.toLocaleString("fr-FR", {
    timeZone: "Africa/Casablanca",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Tableau de bord Sécurité & Attaques Cloudflare (statistiques WAF par règle,
 * évolution chronologique, top pays et export JSON téléchargeable).
 */
export default function AdminSecurityClient() {
  const [days, setDays] = useState<PeriodDays>(1);
  const [data, setData] = useState<AdminSecurityPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadSecurity = useCallback(async (selectedDays: PeriodDays) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<AdminSecurityPayload>("/admin/security", {
        params: { days: selectedDays },
      });
      setData(res.data);
    } catch {
      setError("Impossible de charger les statistiques de sécurité Cloudflare.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurity(days);
  }, [days, loadSecurity]);

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const res = await api.get<Blob>("/admin/security/export", {
        params: { days },
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cloudflare-security-${days}d-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Échec de l'export JSON.");
    } finally {
      setExporting(false);
    }
  };

  const summary = data?.summary;
  const byRule = data?.by_rule ?? [];
  const series = data?.series ?? [];
  const topCountries = data?.top_countries ?? [];
  const maxRuleCount = Math.max(1, ...byRule.map((r) => r.count));
  const maxSeriesEvents = Math.max(1, ...series.map((s) => s.firewall_events));

  return (
    <div className="space-y-6">
      {/* En-tête + Onglets période + Export JSON */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-[#1a0a40] flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-[#F97316]" />
              Sécurité & Attaques (Cloudflare)
            </h1>
            {data?.period && (
              <p className="text-xs text-gray-500 mt-1">
                Période ({data.period.timezone}) :{" "}
                <span className="font-semibold text-gray-700">
                  {new Date(data.period.from).toLocaleString("fr-FR", {
                    timeZone: "Africa/Casablanca",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>{" "}
                →{" "}
                <span className="font-semibold text-gray-700">
                  {new Date(data.period.to).toLocaleString("fr-FR", {
                    timeZone: "Africa/Casablanca",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-gray-100 p-1">
              {TABS.map((t) => {
                const active = days === t.days;
                return (
                  <button
                    key={t.days}
                    type="button"
                    onClick={() => setDays(t.days)}
                    title={t.sublabel}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? "bg-white text-[#EA580C] shadow-sm"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => loadSecurity(days)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Actualiser
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              disabled={loading || exporting || !data?.available}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F97316] text-white text-xs font-bold hover:bg-[#EA580C] disabled:opacity-50 shadow-sm cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? "Export..." : "Exporter JSON"}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {data && !data.available && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{data.error || "API Cloudflare indisponible."}</span>
        </div>
      )}

      {summary && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                <span>Attaques stoppées (WAF)</span>
                <ShieldCheck className="h-4 w-4 text-[#F97316]" />
              </div>
              <p className="text-2xl font-black text-[#1a0a40] mt-2 tabular-nums">
                {formatNumber(summary.firewall_events)}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Règles Custom + Bot Fight Mode
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                <span>Requêtes totales</span>
                <Activity className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="text-2xl font-black text-[#1a0a40] mt-2 tabular-nums">
                {formatNumber(summary.total_requests)}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                dont {formatNumber(summary.page_views)} pages vues
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                <span>Menaces Cloudflare</span>
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              </div>
              <p className="text-2xl font-black text-[#1a0a40] mt-2 tabular-nums">
                {formatNumber(summary.threats)}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                IPs / requêtes jugées à risque
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                <span>Cache Edge Cloudflare</span>
                <Zap className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-black text-[#1a0a40] mt-2 tabular-nums">
                {summary.cache_hit_pct}%
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                {formatNumber(summary.cached_requests)} requêtes en cache
              </p>
            </div>
          </div>

          {/* Attaques par règle + Pays */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Par règle */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center gap-2 mb-4">
                <ShieldAlert className="h-4 w-4 text-[#F97316]" />
                <h2 className="text-sm font-black text-gray-900">
                  Attaques arrêtées par règle Cloudflare
                </h2>
              </div>
              {byRule.length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">
                  Aucun événement pare-feu sur cette période.
                </p>
              ) : (
                <div className="space-y-3">
                  {byRule.map((r) => {
                    const widthPct = Math.max(4, Math.round((r.count / maxRuleCount) * 100));
                    return (
                      <div key={r.rule} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-semibold text-gray-800 truncate" title={r.rule}>
                            {r.rule}
                          </span>
                          <span className="font-black text-gray-900 tabular-nums shrink-0">
                            {formatNumber(r.count)}{" "}
                            <span className="text-gray-400 font-semibold">({r.share_pct}%)</span>
                          </span>
                        </div>
                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#F97316] rounded-full transition-all"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top pays */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center gap-2 mb-4">
                <Globe className="h-4 w-4 text-[#F97316]" />
                <h2 className="text-sm font-black text-gray-900">
                  Top pays (requêtes & menaces)
                </h2>
              </div>
              {topCountries.length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">Aucune donnée pays.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-gray-400 border-b border-gray-100">
                        <th className="pb-2 font-bold">Pays</th>
                        <th className="pb-2 font-bold text-right">Requêtes</th>
                        <th className="pb-2 font-bold text-right">Menaces</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {topCountries.slice(0, 12).map((c) => (
                        <tr key={c.country} className="hover:bg-gray-50/70">
                          <td className="py-2 font-bold text-gray-800">{c.country}</td>
                          <td className="py-2 text-right font-semibold text-gray-700 tabular-nums">
                            {formatNumber(c.requests)}
                          </td>
                          <td className="py-2 text-right font-bold tabular-nums">
                            <span
                              className={
                                c.threats > 0 ? "text-rose-600" : "text-gray-400 font-normal"
                              }
                            >
                              {formatNumber(c.threats)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Série chronologique */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h2 className="text-sm font-black text-gray-900 mb-4">
              Chronologie ({data.unit === "hour" ? "par heure" : "par jour"})
            </h2>
            {series.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">Aucune série disponible.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-gray-400 border-b border-gray-100">
                      <th className="pb-2 font-bold">Créneau</th>
                      <th className="pb-2 font-bold">Attaques WAF</th>
                      <th className="pb-2 font-bold text-right">Menaces CF</th>
                      <th className="pb-2 font-bold text-right">Requêtes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {[...series].reverse().map((s) => {
                      const barPct =
                        s.firewall_events > 0
                          ? Math.max(3, Math.round((s.firewall_events / maxSeriesEvents) * 100))
                          : 0;
                      return (
                        <tr key={s.bucket} className="hover:bg-gray-50/70">
                          <td className="py-2 font-semibold text-gray-700 whitespace-nowrap">
                            {formatBucket(s.bucket, data.unit || "day")}
                          </td>
                          <td className="py-2 w-1/2">
                            <div className="flex items-center gap-2">
                              <span className="font-black text-[#1a0a40] tabular-nums w-14 text-right">
                                {formatNumber(s.firewall_events)}
                              </span>
                              <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#F97316] rounded-full"
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-2 text-right font-bold tabular-nums">
                            <span className={s.threats > 0 ? "text-rose-600" : "text-gray-400"}>
                              {formatNumber(s.threats)}
                            </span>
                          </td>
                          <td className="py-2 text-right font-semibold text-gray-700 tabular-nums">
                            {formatNumber(s.requests)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="text-[11px] text-gray-400 px-1">
            Note (plan Cloudflare Free) : l&apos;API GraphQL fournit les statistiques agrégées par
            règle, créneau et pays (cache 60 s). Pour consulter le détail individuel IP / User-Agent,
            utilisez l&apos;export JSON depuis Cloudflare Dashboard → Security → Analytics.
          </p>
        </>
      )}
    </div>
  );
}
