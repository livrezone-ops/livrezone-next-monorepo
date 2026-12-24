import re
import time
from typing import Optional

import httpx

from ..schemas import BookMetadata, CoverCandidate, SourceEntry
from .base import ProviderResult, normalize_date_str

ITUNES_SEARCH_URL = "https://itunes.apple.com/search"


async def fetch_apple_books(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    title: Optional[str],
    author: Optional[str],
    timeout_seconds: int = 15,
    covers_mode: bool = False,
) -> ProviderResult:
    """Query Apple Books / iTunes Search API (particularly useful for HD cover artwork)."""
    start = time.monotonic()
    source_name = source.name or "Apple Books"

    term = isbn or " ".join(p for p in (title, author) if p)
    if not term:
        return ProviderResult(source.id, source_name, "not_found", "Aucun critère fourni")

    try:
        resp = await client.get(
            ITUNES_SEARCH_URL,
            params={"term": term, "entity": "ebook", "country": "FR", "limit": 5},
            timeout=timeout_seconds,
        )
        if resp.status_code != 200:
            return ProviderResult(
                source.id,
                source_name,
                "not_found",
                f"HTTP {resp.status_code}",
                int((time.monotonic() - start) * 1000),
            )
        results = (resp.json() or {}).get("results") or []
    except httpx.HTTPError as exc:
        return ProviderResult(
            source.id,
            source_name,
            "error",
            f"Erreur Apple Books : {exc}",
            int((time.monotonic() - start) * 1000),
        )

    if not results:
        return ProviderResult(
            source.id,
            source_name,
            "not_found",
            "Aucun résultat",
            int((time.monotonic() - start) * 1000),
        )

    covers: list[CoverCandidate] = []
    for item in results[: (5 if covers_mode else 2)]:
        art = item.get("artworkUrl100") or item.get("artworkUrl60")
        if art:
            hd_url = re.sub(r"\d+x\d+bb", "1000x1000bb", str(art))
            covers.append(
                CoverCandidate(
                    url=hd_url,
                    source=source.id,
                    label=f"Apple Books ({item.get('trackName', '')[:30]})",
                )
            )

    first = results[0]
    desc = first.get("description")
    if desc:
        desc = re.sub(r"<[^>]+>", " ", str(desc))
        desc = re.sub(r"\s+", " ", desc).strip()

    metadata = BookMetadata(
        title=first.get("trackName"),
        authors=[first["artistName"]] if first.get("artistName") else [],
        publication_date=normalize_date_str(first.get("releaseDate")),
        description=desc,
        categories=first.get("genres") or [],
        metadata_source=source.id,
        metadata_sources=[source.id],
    )

    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status="ok",
        message="Résultat Apple Books trouvé",
        duration_ms=int((time.monotonic() - start) * 1000),
        metadata=metadata,
        covers=covers,
    )
