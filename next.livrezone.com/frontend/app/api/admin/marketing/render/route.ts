import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminUser } from "@/lib/admin-auth";
import { renderSocialMockupBuffer } from "@/lib/social-mockups-server";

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

const RenderPayloadSchema = z.object({
  template: z.enum([
    "selection-5",
    "top-3-podium",
    "grille-4",
    "duo-livres",
    "livre-star",
    "collection-flash",
    "story-realiste",
    "main-librairie",
    "ebook-gratuit",
  ]),
  scenePlan: z.enum(["etals", "rayons-bois", "moderne-claire"]).optional(),
  handTone: z.enum(["mate", "claire", "foncee"]).optional(),
  showOverlay: z.boolean().optional(),
  format: z.enum(["story", "post"]),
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
  categoryCode: z.string().nullable().optional(),
  categoryName: z.string().nullable().optional(),
  ctaLabel: z.string().max(80).optional(),
  targetUrl: z.string().max(400).optional(),
  books: z.array(BookSchema).min(1).max(6),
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

  const parsed = RenderPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { message: "Paramètres invalides", issues: parsed.error.issues },
      { status: 422 },
    );
  }

  try {
    const { buffer, contentType, width, height } = await renderSocialMockupBuffer(parsed.data);
    const slug = `${parsed.data.template}-${parsed.data.format}-${width}x${height}.png`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.byteLength),
        "Content-Disposition": `attachment; filename="${slug}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[admin/marketing/render] erreur rendu:", err);
    return NextResponse.json(
      { message: "Erreur lors du rendu de l'affiche" },
      { status: 500 },
    );
  }
}
