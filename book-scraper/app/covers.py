import asyncio
import hashlib
import math
from io import BytesIO
from urllib.parse import urlparse

import httpx
from PIL import Image, ImageStat

from .schemas import CoverCandidate
from .sources.base import ensure_safe_public_url

MAX_COVER_BYTES = 8 * 1024 * 1024
MIN_COVER_BYTES = 1500
MIN_DIMENSION_PX = 80

PLACEHOLDER_URL_MARKERS = (
    "no-cover",
    "no_cover",
    "nocover",
    "no-image",
    "no_image",
    "noimage",
    "image-not-available",
    "image_not_available",
    "imagenotavailable",
    "not-available",
    "not_available",
    "placeholder",
    "default-cover",
    "default_cover",
    "missing-cover",
    "missing_cover",
    "coming-soon",
    "coming_soon",
    "pas-de-couverture",
    "sans-couverture",
    "blank.gif",
    "1x1.",
)

# Exact SHA-256 hashes of known generic "image not available" / 1x1 placeholders
KNOWN_PLACEHOLDER_SHA256 = frozenset({
    # Google Books zoom=0 (575x750 PNG, 9103 B) "image not available"
    "3efa8c43e5b4348f303a528c81adf435f0111ea752fe9f0f6241478b60987fa6",
    # Google Books zoom=1 (128x170 PNG, 1269 B) "image not available"
    "e3f8c414b288cbdf4e6d1e00eb6d3826157d10a5b5628b9318f726ea490eca12",
    # Open Library 1x1 GIF
    "546c5cf136073615afda5cab173feff341171a26a848cf7ce09bb8bd8b07ce89",
    # Amazon 1x1 GIF
    "cf4724b2f736ed1a0ae6bc28f1ead963d9cd2c1fd87b6ef32e7799fc1c5c8bda",
})


def is_placeholder_cover_url(url: str) -> bool:
    """Return True if the URL path or query matches a known generic placeholder pattern."""
    if not url:
        return True
    parsed = urlparse(url.strip())
    haystack = f"{parsed.path}?{parsed.query}".lower()
    return any(marker in haystack for marker in PLACEHOLDER_URL_MARKERS)


def is_blank_or_placeholder_image(img: Image.Image, data: bytes) -> bool:
    """Detect blank/solid images and generic monochrome 'no cover' placeholder cards."""
    if hashlib.sha256(data).hexdigest() in KNOWN_PLACEHOLDER_SHA256:
        return True

    # Composite transparent images onto white so empty PNGs don't appear solid black
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.split()[3])
        rgb = bg
    else:
        rgb = img.convert("RGB")

    width, height = rgb.size
    stat = ImageStat.Stat(rgb)
    avg_std = sum(stat.stddev) / len(stat.stddev) if stat.stddev else 0.0

    # Fast rejection for completely blank / solid images
    if avg_std < 8.0:
        return True

    gray = rgb.convert("L")
    hist = gray.histogram()
    total = sum(hist) or 1
    entropy = -sum((c / total) * math.log2(c / total) for c in hist if c > 0)

    if entropy < 1.2:
        return True

    small = rgb.resize((64, 64))
    colors = small.getcolors(maxcolors=4096)
    uniq = len(colors) if colors else 4096
    top_pct = (max(c[0] for c in colors) / (64 * 64) * 100.0) if colors else 0.0

    if top_pct >= 92.0:
        return True

    pixels = list(small.getdata())
    avg_sat = sum(max(p) - min(p) for p in pixels) / len(pixels) if pixels else 0.0

    # Generic monochrome "image not available" / "pas de couverture" card (e.g. grey/white box + text)
    if entropy < 2.2 and avg_sat < 3.0 and uniq < 180 and top_pct >= 70.0:
        return True

    # Large sparse flat placeholder card
    if width >= 300 and height >= 300 and entropy < 1.8 and top_pct >= 80.0:
        return True

    return False


async def probe_cover_candidate(
    client: httpx.AsyncClient,
    candidate: CoverCandidate,
    timeout_seconds: int = 12,
) -> CoverCandidate | None:
    """Download an image candidate briefly to verify validity, reject placeholders, and extract true dimensions."""
    if is_placeholder_cover_url(candidate.url):
        return None
    if not await ensure_safe_public_url(candidate.url):
        return None

    try:
        resp = await client.get(
            candidate.url,
            timeout=timeout_seconds,
            follow_redirects=True,
            headers={
                "User-Agent": "LivrezoneBookScraper/1.0 (+https://livrezone.com)",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        )
    except httpx.HTTPError:
        return None

    if resp.status_code != 200:
        return None

    final_url = str(resp.url)
    if is_placeholder_cover_url(final_url):
        return None

    content_type = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
    if content_type and not content_type.startswith("image/"):
        return None

    data = resp.content
    if len(data) < MIN_COVER_BYTES or len(data) > MAX_COVER_BYTES:
        return None

    try:
        with Image.open(BytesIO(data)) as img:
            width, height = img.size
            fmt = (img.format or "").lower()
            if width < MIN_DIMENSION_PX or height < MIN_DIMENSION_PX:
                return None
            if is_blank_or_placeholder_image(img, data):
                return None
    except Exception:
        return None

    mime = content_type or (f"image/{fmt}" if fmt else "image/jpeg")
    quality_score = width * height
    return candidate.model_copy(
        update={
            "url": final_url,
            "width": width,
            "height": height,
            "size_bytes": len(data),
            "mime_type": mime,
            "quality_score": quality_score,
        }
    )


async def dedupe_and_probe_covers(
    client: httpx.AsyncClient,
    candidates: list[CoverCandidate],
    probe: bool = True,
    timeout_seconds: int = 12,
) -> list[CoverCandidate]:
    """Deduplicate cover URLs, probe dimensions concurrently, and sort highest quality first."""
    seen: set[str] = set()
    unique: list[CoverCandidate] = []
    for c in candidates:
        url = (c.url or "").strip()
        if not url or is_placeholder_cover_url(url):
            continue
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            continue
        if url in seen:
            continue
        seen.add(url)
        unique.append(c)

    if not probe or not unique:
        return unique

    semaphore = asyncio.Semaphore(6)

    async def _guarded(cand: CoverCandidate) -> CoverCandidate | None:
        async with semaphore:
            return await probe_cover_candidate(client, cand, timeout_seconds=timeout_seconds)

    probed = await asyncio.gather(*(_guarded(c) for c in unique))
    valid = [c for c in probed if c is not None]

    # Deduplicate again after redirects (e.g., Zoom variants resolving to same final asset)
    final_seen: set[str] = set()
    deduped: list[CoverCandidate] = []
    for item in sorted(valid, key=lambda x: (x.quality_score, x.size_bytes or 0), reverse=True):
        if item.url in final_seen:
            continue
        final_seen.add(item.url)
        deduped.append(item)

    return deduped
