import type { Metadata, Viewport } from "next";
import Script from "next/script";
import localFont from "next/font/local";
import "./globals.css";
import Providers from "./providers";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ReferralTracker from "@/components/ReferralTracker";
import ReferralBanner from "@/components/ReferralBanner";
import NavigationProgress from "@/components/NavigationProgress";
import { toJsonLd } from "@/lib/safe-json-ld";
import { SITE_URL } from "@/lib/site-url";
import { ogDefaults } from "@/lib/og";

const notoSans = localFont({
  src: "./fonts/noto-sans-latin-wght-normal.woff2",
  weight: "300 800",
  style: "normal",
  variable: "--font-noto-sans",
  display: "swap",
});

const notoKufiArabic = localFont({
  src: "./fonts/noto-kufi-arabic-arabic-wght-normal.woff2",
  weight: "400 900",
  style: "normal",
  variable: "--font-noto-kufi-arabic",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#6D28D9",
  colorScheme: "light",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  alternates: {
    canonical: "/",
  },
  title: {
    default: "LivreZone | Achat & Vente de Livres Neufs et d'Occasion au Maroc",
    template: "%s | LivreZone",
  },
  description:
    "Achetez et vendez vos livres neufs et d'occasion au Maroc. Des milliers d'annonces de librairies et particuliers partout dans le Royaume.",
  openGraph: {
    type: "website",
    url: SITE_URL,
    ...ogDefaults(),
    title: "LivreZone | Achat & Vente de Livres Neufs et d'Occasion au Maroc",
    description:
      "Achetez et vendez vos livres neufs et d'occasion au Maroc. Des milliers d'annonces de librairies et particuliers partout dans le Royaume.",
  },
  twitter: {
    card: "summary_large_image",
    title: "LivreZone | Achat & Vente de Livres Neufs et d'Occasion au Maroc",
    description:
      "Achetez et vendez vos livres neufs et d'occasion au Maroc. Des milliers d'annonces de librairies et particuliers partout dans le Royaume.",
    images: ["/og-image.png"],
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "LivreZone",
      url: SITE_URL,
      logo: `${SITE_URL}/og-image.png`,
      description: "Première marketplace de livres neufs et d'occasion au Maroc.",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "LivreZone",
      publisher: {
        "@id": `${SITE_URL}/#organization`,
      },
      potentialAction: {
        "@type": "SearchAction",
        target: `${SITE_URL}/annonces?search={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      className="h-full antialiased light"
      style={{ colorScheme: "light" }}
    >
      <body className={`${notoSans.variable} ${notoKufiArabic.variable} min-h-full flex flex-col bg-gray-50 text-gray-900`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLd(jsonLd) }}
        />
        {/* Mesure d'audience Umami auto-hébergée (infra-umami/) — sans cookies,
            pas de bandeau de consentement requis. data-domains : ne compter que
            la prod, pas les environnements de dev. */}
        <Script
          src="https://umami.livrezone.com/script.js"
          data-website-id="fde83f16-4cc8-469f-b905-87aaf000a8be"
          data-domains="livrezone.com"
          strategy="afterInteractive"
        />
        <Providers>
          <NavigationProgress />
          <ReferralTracker />
          <Header />
          <ReferralBanner />
          <main className="flex-grow flex flex-col">
            {children}
          </main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
