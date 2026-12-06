import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

// Bots SEO/IA indésirables : interdiction explicite (standard robots.txt).
// Doubleur « doux » du bloc 403 Caddy (domains/livrezone.com.conf, 03/12/2026)
// : les crawlers conformes (Semrush, Yandex, MJ12, Ahrefs…) renoncent après
// lecture, les autres se prennent le 403 frontal. /robots.txt reste servi à
// tout le monde pour que ces règles restent lisibles.
const BOTS_INDESIRABLES = [
  "SERankingBacklinksBot",
  "SemrushBot",
  "meta-externalagent",
  "meta-webindexer",
  "YandexBot",
  "ElevenlabsCrawler",
  "MJ12bot",
  "Amazonbot",
  "Reflectionbot",
  "PetalBot",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "CCBot",
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "Bytespider",
  "AhrefsBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/dashboard",
          "/profile",
          "/profile/complete",
          "/annonces/create",
          "/annonces/*/edit",
          "/login",
        ],
      },
      {
        userAgent: BOTS_INDESIRABLES,
        disallow: "/",
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: new URL(SITE_URL).host,
  };
}
