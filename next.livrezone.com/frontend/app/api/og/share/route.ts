import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getPublicListing, resolveListingCover } from "@/lib/listings-api";
import { OG_CACHE_DIR, TEMPLATE_VERSION } from "@/lib/og-cache";
import { decodeShareToken } from "@/lib/share-token";
import { type SocialBookItem } from "@/lib/social-mockups";
import { renderSocialMockupBuffer } from "@/lib/social-mockups-server";

export const dynamic = "force-dynamic";

const LONG_CACHE =
  "public, max-age=86400, stale-while-revalidate=604800, immutable";

const memory = new Map<string, Buffer>();
const MEMORY_MAX = 40;
let diskDisabled = false;

function remember(key: string, buf: Buffer): void {
  if (memory.size >= MEMORY_MAX) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  memory.set(key, buf);
}

async function staticBrandImage(): Promise<NextResponse> {
  try {
    const png = await readFile(path.join(process.cwd(), "public", "og-image.png"));
    return new NextResponse(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Cache-Control": LONG_CACHE },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}

export async function GET(request: Request) {
  const d = new URL(request.url).searchParams.get("d") || "";
  const payload = decodeShareToken(d);
  if (!payload) {
    return staticBrandImage();
  }

  const hash = createHash("sha256").update(d).digest("hex").slice(0, 16);
  const key = `og-share-${TEMPLATE_VERSION}-${hash}`;
  const etag = `"${key}"`;

  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": LONG_CACHE },
    });
  }

  const mem = memory.get(key);
  if (mem) {
    return new NextResponse(new Uint8Array(mem), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": LONG_CACHE,
        "Content-Length": String(mem.byteLength),
        ETag: etag,
      },
    });
  }

  const diskFile = path.join(/*turbopackIgnore: true*/ OG_CACHE_DIR, `${key}.jpg`);
  try {
    const cached = await readFile(/*turbopackIgnore: true*/ diskFile);
    remember(key, cached);
    return new NextResponse(new Uint8Array(cached), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": LONG_CACHE,
        "Content-Length": String(cached.byteLength),
        ETag: etag,
      },
    });
  } catch {
    // miss disque
  }

  try {
    const listings = await Promise.all(
      payload.ids.map((id) => getPublicListing(String(id))),
    );
    const books: SocialBookItem[] = listings
      .filter((l): l is NonNullable<typeof l> => Boolean(l))
      .map((l) => {
        const original = Number(l.price) || 0;
        const discounted = Number(l.discount_price);
        const hasPromo =
          l.discount_price != null &&
          Number.isFinite(discounted) &&
          discounted > 0 &&
          discounted < original;
        const rawAuthors = l.book?.authors;
        const author = Array.isArray(rawAuthors)
          ? rawAuthors.filter(Boolean).join(", ")
          : typeof rawAuthors === "string"
            ? rawAuthors
            : null;
        return {
          id: l.id,
          title: l.title,
          isbn: l.isbn_13 || l.book?.isbn_13 || null,
          price: hasPromo ? discounted : original,
          originalPrice: hasPromo ? original : null,
          condition: l.book_condition,
          author,
          city: l.user?.profile?.city?.name ?? null,
          summary: l.description ?? null,
          coverDataUri: resolveListingCover(l),
        };
      });

    if (books.length === 0) {
      return staticBrandImage();
    }

    const { buffer } = await renderSocialMockupBuffer(
      {
        template: payload.t,
        format: payload.f,
        theme: payload.th,
        topBadge: payload.b,
        headline: payload.h,
        subtitle: payload.s,
        categoryName: payload.cn,
        targetUrl: payload.u,
        scenePlan: payload.sp,
        handTone: payload.ht,
        showOverlay: payload.ov,
        books,
      },
      "jpeg",
    );

    remember(key, buffer);
    if (!diskDisabled) {
      try {
        await mkdir(/*turbopackIgnore: true*/ OG_CACHE_DIR, { recursive: true });
        const tmp = path.join(/*turbopackIgnore: true*/ OG_CACHE_DIR, `${key}.tmp-${process.pid}-${Date.now()}`);
        await writeFile(/*turbopackIgnore: true*/ tmp, buffer);
        await rename(/*turbopackIgnore: true*/ tmp, /*turbopackIgnore: true*/ diskFile);
      } catch {
        diskDisabled = true;
      }
    }

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": LONG_CACHE,
        "Content-Length": String(buffer.byteLength),
        ETag: etag,
      },
    });
  } catch (err) {
    console.error("[og/share] erreur rendu:", err);
    return staticBrandImage();
  }
}
