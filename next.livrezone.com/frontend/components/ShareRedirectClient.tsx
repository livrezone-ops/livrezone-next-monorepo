"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";

export default function ShareRedirectClient({
  targetUrl,
  title,
  subtitle,
}: {
  targetUrl: string;
  title: string;
  subtitle: string;
}) {
  // Redirection côté client uniquement pour que les robots (Facebook / WhatsApp)
  // restent sur /partage?d=... et lisent les balises og:image personnalisées.
  useEffect(() => {
    const timer = setTimeout(() => {
      window.location.replace(targetUrl);
    }, 150);
    return () => clearTimeout(timer);
  }, [targetUrl]);

  return (
    <div className="min-h-[65vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white border border-purple-100 rounded-3xl p-8 text-center shadow-xl space-y-5">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#6D28D9] text-white flex items-center justify-center shadow-lg">
          <BookOpen className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-black text-slate-900">{title}</h1>
          <p className="text-sm text-gray-500">{subtitle}</p>
        </div>
        <Link
          href={targetUrl}
          className="inline-flex items-center justify-center gap-2 bg-[#F97316] hover:bg-[#EA580C] text-white font-black text-sm px-6 py-3 rounded-xl shadow-md transition-all"
        >
          <span>Accéder sur LivreZone</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
