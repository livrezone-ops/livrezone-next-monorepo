import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminUser } from "@/lib/admin-auth";
import { CAROUSEL_MAX_BOOKS } from "@/lib/social-mockups";
import { renderCarouselZipBuffer } from "@/lib/social-mockups-server";

export const dynamic = "force-dynamic";

const BookSchema = z.object({
  id: z.number().optional(),
  title: z.string().min(1).max(200),
  isbn: z.string().nullable().optional(),
  price: z.number().min(0),
  originalPrice: z.number().nullable().optional(),
  condition: z.string().nullable().optional(),
  author: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  categoryCode: z.string().nullable().optional(),
  categoryName: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  coverDataUri: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  isFreeEbook: z.boolean().optional(),
  pageCount: z.number().nullable().optional(),
  fileSizeLabel: z.string().nullable().optional(),
  license: z.string().nullable().optional(),
  downloadUrl: z.string().nullable().optional(),
});

const CarouselPayloadSchema = z.object({
  format: z.enum(["story", "post"]).default("post"),
  theme: z
    .enum([
      "violet-royal",
      "orange-promo",
      "clair-editorial",
      "emeraude-savoir",
      "bleu-nuit",
      "sable-kraft",
      "bordeaux-classique",
      "noir-or",
    ])
    .optional(),
  topBadge: z.string().max(60).optional(),
  headline: z.string().max(120).optional(),
  subtitle: z.string().max(220).optional(),
  categoryName: z.string().nullable().optional(),
  ctaLabel: z.string().max(120).optional(),
  targetUrl: z.string().max(400).optional(),
  books: z.array(BookSchema).min(1).max(CAROUSEL_MAX_BOOKS),
});

export async function POST(request: Request) {
  const user = await getAdminUser();
  if (!user) {
    return NextResponse.json({ message: "Non authentifié" }, { status: 401 });
  }
  if (!user.is_admin) {
    return NextResponse.json({ message: "Accès réservé aux administrateurs" }, { status: 403 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
    if (
      rawBody &&
      typeof rawBody === "object" &&
      "data" in rawBody &&
      typeof (rawBody as { data?: unknown }).data === "string"
    ) {
      const b64 = (rawBody as { data: string }).data
        .replace(/-/g, "+")
        .replace(/_/g, "/");
      rawBody = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    }
  } catch {
    return NextResponse.json({ message: "Corps JSON invalide" }, { status: 400 });
  }

  const parsed = CarouselPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { message: "Paramètres invalides", issues: parsed.error.issues },
      { status: 422 },
    );
  }

  try {
    const { buffer, slideCount, width, height } = await renderCarouselZipBuffer(parsed.data);
    const filename = `livrezone-carrousel-${slideCount}slides-${width}x${height}.zip`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(buffer.byteLength),
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[admin/marketing/render-carousel] erreur rendu:", err);
    return NextResponse.json(
      { message: "Erreur lors de la génération du carrousel ZIP" },
      { status: 500 },
    );
  }
}
