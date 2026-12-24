"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  BookOpen,
  Clock,
  Eye,
  Globe,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import api from "@/lib/axios";

type PeriodDays = 1 | 7 | 14 | 30;

interface UmamiMetric {
  name: string;
  count: number;
}

interface UmamiSeriesPoint {
  x: string;
  y: number;
}

interface AdminStatsPayload {
  period: {
    days: PeriodDays;
    timezone: string;
    from: string;
    to: string;
  };
  database: {
    totals: {
      users: number;
      active_users: number;
      listings: number;
      published_listings: number;
      orders: number;
      books: number;
    };
    period: {
      users: number;
      listings: number;
      orders: number;
    };
    daily: Array<{
      date: string;
      users: number;
      listings: number;
      orders: number;
    }>;
    listings_by_status: Array<{
      status: string;
      count: number;
    }>;
    listings_concentration?: {
      distinct_sellers: number;
      published_distinct_sellers: number;
      top1_share_pct: number;
      top3_share_pct: number;
      top_sellers: Array<{
        user_id: number;
        name: string;
        nickname: string | null;
        count: number;
        share_pct: number;
      }>;
    };
  };
  umami:
    | {
        available: false;
        error?: string;
      }
    | {
        available: true;
        unit: "hour" | "day";
        summary: {
          pageviews: number;
          visitors: number;
          visits: number;
          bounces: number;
          totaltime: number;
          comparison: {
            pageviews: number;
            visitors: number;
            visits: number;
          };
        };
        series: {
          pageviews: UmamiSeriesPoint[];
          sessions: UmamiSeriesPoint[];
        };
        top_pages: UmamiMetric[];
        top_referrers: UmamiMetric[];
        top_countries: UmamiMetric[];
        devices: UmamiMetric[];
        events?: UmamiMetric[];
      };
}

const TABS: Array<{ days: PeriodDays; label: string; sublabel: string }> = [
  { days: 1, label: "1 jour", sublabel: "Depuis minuit" },
  { days: 7, label: "7 jours", sublabel: "Semaine glissante" },
  { days: 14, label: "14 jours", sublabel: "2 semaines" },
  { days: 30, label: "30 jours", sublabel: "1 mois" },
];

function formatNumber(n: number): string {
  return new Intl.NumberFormat("fr-FR").format(n);
}

function formatDuration(totalSeconds: number, visits: number): string {
  if (!visits || totalSeconds <= 0) return "0s";
  const avg = Math.round(totalSeconds / visits);
  const mins = Math.floor(avg / 60);
  const secs = avg % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function formatAxisLabel(iso: string, unit: "hour" | "day"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (unit === "hour") {
    return d.toLocaleTimeString("fr-FR", {
      timeZone: "Africa/Casablanca",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleDateString("fr-FR", {
    timeZone: "Africa/Casablanca",
    day: "2-digit",
    month: "2-digit",
  });
}

function DeltaBadge({ current, previous }: { current: number; previous: number }) {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  const positive = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-bold px-1.5 py-0.5 rounded-full ${
        positive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
      }`}
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? `+${pct}%` : `${pct}%`}
    </span>
  );
}

function MetricListCard({
  title,
  icon: Icon,
  items,
  emptyLabel,
  fallbackName = "(direct)",
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  items: UmamiMetric[];
  emptyLabel: string;
  fallbackName?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-center gap-2 mb-4">
        <Icon className="h-4 w-4 text-[#F97316]" />
        <h3 className="text-sm font-black text-gray-900">{title}</h3>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-gray-400 py-4 text-center">{emptyLabel}</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item, idx) => {
            const label = item.name || fallbackName;
            const widthPct = Math.max(4, Math.round((item.count / max) * 100));
            return (
              <div key={`${label}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-gray-700 truncate" title={label}>
                    {label}
                  </span>
                  <span className="font-black text-gray-900 tabular-nums shrink-0">
                    {formatNumber(item.count)}
                  </span>
                </div>
                <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#F97316]/80 rounded-full transition-all"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Tableau de bord statistiques (trafic Umami + activité base de données)
 * filtrable par onglets 1 / 7 / 14 / 30 jours à compter de minuit.
 */
export default function AdminStatsClient() {
  const [days, setDays] = useState<PeriodDays>(1);
  const [data, setData] = useState<AdminStatsPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async (selectedDays: PeriodDays) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<AdminStatsPayload>("/admin/stats", {
        params: { days: selectedDays },
      });
      setData(res.data);
    } catch {
      setError("Impossible de charger les statistiques.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats(days);
  }, [days, loadStats]);

  const umami = data?.umami;
  const db = data?.database;

  const bounceRate =
    umami && umami.available && umami.summary.visits > 0
      ? Math.round((umami.summary.bounces / umami.summary.visits) * 100)
      : 0;

  const seriesMerged = (() => {
    if (!umami || !umami.available) return [];
    const sessionMap = new Map(umami.series.sessions.map((s) => [s.x, s.y]));
    return umami.series.pageviews.map((p) => ({
      x: p.x,
      pageviews: p.y,
      visits: sessionMap.get(p.x) ?? 0,
    }));
  })();
  const maxSeriesPv = Math.max(1, ...seriesMerged.map((s) => s.pageviews));

  return (
    <div className="space-y-6">
      {/* En-tête + Onglets période */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-[#1a0a40] flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-[#F97316]" />
              Statistiques & Trafic
            </h1>
            {data?.period && (
              <p className="text-xs text-gray-500 mt-1">
                Période depuis minuit ({data.period.timezone}) :{" "}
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
            <div className="inline-flex bg-gray-100 p-1 rounded-xl">
              {TABS.map((tab) => {
                const active = days === tab.days;
                return (
                  <button
                    key={tab.days}
                    type="button"
                    onClick={() => setDays(tab.days)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      active
                        ? "bg-[#F97316] text-white shadow-sm"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => loadStats(days)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Actualiser
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold rounded-2xl p-4">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center text-sm text-gray-400">
          Chargement des statistiques...
        </div>
      ) : (
        data && (
          <>
            {/* KPIs Trafic Web (Umami) */}
            <section className="space-y-4">
              <h2 className="text-xs font-black uppercase tracking-wider text-gray-400 px-1">
                Trafic Web (Umami)
              </h2>

              {!umami || !umami.available ? (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-2xl p-4">
                  {umami && "error" in umami && umami.error
                    ? umami.error
                    : "Données Umami temporairement indisponibles."}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                      <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                        <span>Pages vues</span>
                        <Eye className="h-4 w-4 text-[#F97316]" />
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2">
                        <span className="text-2xl font-black text-gray-900 tabular-nums">
                          {formatNumber(umami.summary.pageviews)}
                        </span>
                        <DeltaBadge
                          current={umami.summary.pageviews}
                          previous={umami.summary.comparison.pageviews}
                        />
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                      <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                        <span>Visites</span>
                        <Activity className="h-4 w-4 text-indigo-500" />
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2">
                        <span className="text-2xl font-black text-gray-900 tabular-nums">
                          {formatNumber(umami.summary.visits)}
                        </span>
                        <DeltaBadge
                          current={umami.summary.visits}
                          previous={umami.summary.comparison.visits}
                        />
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                      <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                        <span>Visiteurs uniques</span>
                        <Users className="h-4 w-4 text-emerald-500" />
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2">
                        <span className="text-2xl font-black text-gray-900 tabular-nums">
                          {formatNumber(umami.summary.visitors)}
                        </span>
                        <DeltaBadge
                          current={umami.summary.visitors}
                          previous={umami.summary.comparison.visitors}
                        />
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                      <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                        <span>Durée moy. / Rebond</span>
                        <Clock className="h-4 w-4 text-amber-500" />
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2">
                        <span className="text-2xl font-black text-gray-900 tabular-nums">
                          {formatDuration(umami.summary.totaltime, umami.summary.visits)}
                        </span>
                        <span className="text-xs font-bold text-gray-500">{bounceRate}% rebond</span>
                      </div>
                    </div>
                  </div>

                  {/* Graphique évolution */}
                  {seriesMerged.length > 0 && (
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-black text-gray-900">
                          Évolution ({umami.unit === "hour" ? "par heure" : "par jour"})
                        </h3>
                        <span className="text-[11px] text-gray-400 font-semibold">
                          Pages vues / visites
                        </span>
                      </div>
                      <div className="flex items-end gap-1.5 h-40 pt-4 overflow-x-auto">
                        {seriesMerged.map((pt) => {
                          const hPct = Math.max(4, Math.round((pt.pageviews / maxSeriesPv) * 100));
                          const label = formatAxisLabel(pt.x, umami.unit);
                          return (
                            <div
                              key={pt.x}
                              className="flex-1 min-w-[22px] flex flex-col items-center gap-1 group"
                              title={`${label} : ${pt.pageviews} vues, ${pt.visits} visites`}
                            >
                              <span className="text-[10px] font-bold text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity tabular-nums">
                                {pt.pageviews}
                              </span>
                              <div className="w-full flex items-end justify-center h-28 bg-gray-50 rounded-t-lg overflow-hidden">
                                <div
                                  className="w-full bg-[#F97316] group-hover:bg-[#EA580C] rounded-t-md transition-all"
                                  style={{ height: `${hPct}%` }}
                                />
                              </div>
                              <span className="text-[10px] text-gray-400 font-semibold truncate max-w-full">
                                {label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Détails Top Pages / Sources / Pays / Appareils */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <MetricListCard
                      title="Pages les plus consultées"
                      icon={Eye}
                      items={umami.top_pages}
                      emptyLabel="Aucune page vue sur la période."
                    />
                    <MetricListCard
                      title="Sources de trafic (Referrers)"
                      icon={Globe}
                      items={umami.top_referrers}
                      emptyLabel="Aucun référent enregistré sur la période."
                    />
                    <MetricListCard
                      title="Interactions (WhatsApp, Appels, Chat...)"
                      icon={Activity}
                      items={umami.events ?? []}
                      emptyLabel="Aucune interaction enregistrée sur la période."
                      fallbackName="Événement"
                    />
                    <MetricListCard
                      title="Pays"
                      icon={Globe}
                      items={umami.top_countries}
                      emptyLabel="Aucune donnée géographique."
                      fallbackName="Inconnu"
                    />
                    <MetricListCard
                      title="Appareils"
                      icon={Smartphone}
                      items={umami.devices}
                      emptyLabel="Aucune donnée d'appareil."
                      fallbackName="Inconnu"
                    />
                  </div>
                </>
              )}
            </section>

            {/* Section Base de données (MariaDB) */}
            {db && (
              <section className="space-y-4">
                <h2 className="text-xs font-black uppercase tracking-wider text-gray-400 px-1">
                  Activité Plateforme (Base de données)
                </h2>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                    <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                      <span>Inscriptions (période)</span>
                      <UserPlus className="h-4 w-4 text-emerald-500" />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-2xl font-black text-gray-900 tabular-nums">
                        +{formatNumber(db.period.users)}
                      </span>
                      <span className="text-xs text-gray-400 font-semibold">
                        Total : {formatNumber(db.totals.users)}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                    <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                      <span>Annonces (période)</span>
                      <BookOpen className="h-4 w-4 text-[#F97316]" />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-2xl font-black text-gray-900 tabular-nums">
                        +{formatNumber(db.period.listings)}
                      </span>
                      <span className="text-xs text-gray-400 font-semibold">
                        Total : {formatNumber(db.totals.listings)}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                    <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                      <span>Demandes / Commandes</span>
                      <ShoppingBag className="h-4 w-4 text-indigo-500" />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-2xl font-black text-gray-900 tabular-nums">
                        +{formatNumber(db.period.orders)}
                      </span>
                      <span className="text-xs text-gray-400 font-semibold">
                        Total : {formatNumber(db.totals.orders)}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                    <div className="flex items-center justify-between text-xs text-gray-500 font-bold">
                      <span>Catalogue Livres</span>
                      <BookOpen className="h-4 w-4 text-purple-500" />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-2xl font-black text-gray-900 tabular-nums">
                        {formatNumber(db.totals.books)}
                      </span>
                      <span className="text-xs text-gray-400 font-semibold">
                        {formatNumber(db.totals.published_listings)} en ligne
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tableau jour par jour + statuts */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                    <h3 className="text-sm font-black text-gray-900 mb-3">
                      Détail quotidien (Base de données)
                    </h3>
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-xs">
                        <thead className="text-left text-gray-400 border-b border-gray-100 sticky top-0 bg-white">
                          <tr>
                            <th className="py-2 font-bold">Date</th>
                            <th className="py-2 font-bold text-right">Inscriptions</th>
                            <th className="py-2 font-bold text-right">Annonces</th>
                            <th className="py-2 font-bold text-right">Commandes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {[...db.daily].reverse().map((row) => (
                            <tr key={row.date} className="hover:bg-gray-50/70">
                              <td className="py-2 font-semibold text-gray-700 tabular-nums">
                                {row.date}
                              </td>
                              <td className="py-2 text-right font-bold text-emerald-700 tabular-nums">
                                {row.users}
                              </td>
                              <td className="py-2 text-right font-bold text-[#EA580C] tabular-nums">
                                {row.listings}
                              </td>
                              <td className="py-2 text-right font-bold text-indigo-700 tabular-nums">
                                {row.orders}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                    <h3 className="text-sm font-black text-gray-900 mb-3">
                      Annonces par statut (Total)
                    </h3>
                    <div className="space-y-2">
                      {db.listings_by_status.map((item) => (
                        <div
                          key={item.status}
                          className="flex items-center justify-between text-xs py-1.5 border-b border-gray-50 last:border-0"
                        >
                          <span className="font-semibold text-gray-600">{item.status}</span>
                          <span className="font-black text-gray-900 tabular-nums">
                            {formatNumber(item.count)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Concentration des publications par vendeur */}
                {db.listings_concentration && (
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                      <div>
                        <h3 className="text-sm font-black text-gray-900">
                          Concentration des publications (période)
                        </h3>
                        <p className="text-xs text-gray-400">
                          Répartition des annonces créées par vendeur ({formatNumber(db.listings_concentration.published_distinct_sellers)} vendeurs actifs en ligne au total)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-1 rounded-full bg-gray-100 font-bold text-gray-700">
                          {formatNumber(db.listings_concentration.distinct_sellers)} vendeur(s) actif(s)
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-full font-bold ${
                            db.listings_concentration.top1_share_pct >= 50
                              ? "bg-amber-50 text-amber-800"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          Top 1 : {db.listings_concentration.top1_share_pct}%
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-indigo-50 font-bold text-indigo-700">
                          Top 3 : {db.listings_concentration.top3_share_pct}%
                        </span>
                      </div>
                    </div>

                    {db.listings_concentration.top_sellers.length === 0 ? (
                      <p className="text-xs text-gray-400 py-4 text-center">
                        Aucune annonce publiée sur cette période.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {db.listings_concentration.top_sellers.map((seller) => {
                          const label = seller.nickname || seller.name || `Utilisateur #${seller.user_id}`;
                          const widthPct = Math.max(4, Math.round(seller.share_pct));
                          return (
                            <div key={seller.user_id} className="space-y-1">
                              <div className="flex items-center justify-between text-xs gap-2">
                                <Link
                                  href={`/admin/utilisateurs/${seller.user_id}`}
                                  className="font-semibold text-gray-700 hover:text-[#EA580C] truncate"
                                  title={seller.name}
                                >
                                  {label}
                                </Link>
                                <span className="font-black text-gray-900 tabular-nums shrink-0">
                                  {formatNumber(seller.count)}{" "}
                                  <span className="text-gray-400 font-semibold">
                                    ({seller.share_pct}%)
                                  </span>
                                </span>
                              </div>
                              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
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
                )}
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}
