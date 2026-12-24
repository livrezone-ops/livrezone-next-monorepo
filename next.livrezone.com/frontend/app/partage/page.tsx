import type { Metadata } from "next";
import ShareRedirectClient from "@/components/ShareRedirectClient";
import { decodeShareToken, sanitizeLivreZoneUrl } from "@/lib/share-token";
import { MOCKUP_FORMATS } from "@/lib/social-mockups";
import { SITE_URL } from "@/lib/site-url";
import { ogDefaults } from "@/lib/og";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ d?: string | string[] }>;
}

function readToken(raw?: string | string[]): string {
  return Array.isArray(raw) ? raw[0] || "" : raw || "";
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams;
  const d = readToken(sp.d);
  const payload = decodeShareToken(d);

  if (!payload) {
    return {
      title: "Sélection LivreZone",
      openGraph: {
        title: "Sélection LivreZone",
        description: "Découvrez nos livres neufs et d'occasion sur LivreZone.",
        type: "website",
        ...ogDefaults(),
      },
      robots: { index: false, follow: true },
    };
  }

  const title = payload.h || payload.b || "Sélection LivreZone";
  const description =
    payload.s ||
    `Découvrez cette sélection ${payload.cn ? `${payload.cn} ` : ""}sur LivreZone — livres neufs et d'occasion au Maroc.`;
  const spec = MOCKUP_FORMATS[payload.f] ?? MOCKUP_FORMATS.post;
  const imageUrl = `${SITE_URL}/api/og/share?d=${encodeURIComponent(d)}`;
  const shareUrl = `${SITE_URL}/partage?d=${encodeURIComponent(d)}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "fr_MA",
      siteName: "LivreZone",
      url: shareUrl,
      images: [
        {
          url: imageUrl,
          secureUrl: imageUrl,
          type: "image/jpeg",
          width: spec.width,
          height: spec.height,
          alt: `${title} — LivreZone`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
    robots: { index: false, follow: true },
  };
}

export default async function ShareLandingPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const d = readToken(sp.d);
  const payload = decodeShareToken(d);

  const targetUrl = sanitizeLivreZoneUrl(payload?.u);
  const title = payload?.h || payload?.b || "Sélection LivreZone";
  const subtitle = payload?.s || "Redirection en cours vers la sélection sur LivreZone…";

  return <ShareRedirectClient targetUrl={targetUrl} title={title} subtitle={subtitle} />;
}
