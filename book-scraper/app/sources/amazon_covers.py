import time
from typing import Optional

import httpx

from ..covers import probe_cover_candidate
from ..isbn import isbn13_to_isbn10, normalize_isbn
from ..schemas import CoverCandidate, SourceEntry
from .base import ProviderResult

AMAZON_REGIONS = (
    ("08", "Amazon FR"),
    ("01", "Amazon US"),
)


async def fetch_amazon_covers(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    timeout_seconds: int = 12,
) -> ProviderResult:
    """Fetch public book cover image from Amazon's ISBN-10 image CDN (.08 FR / .01 US)."""
    start = time.monotonic()
    source_name = source.name or "Amazon Covers CDN"

    norm = normalize_isbn(isbn)
    if not norm:
        return ProviderResult(source.id, source_name, "not_found", "ISBN requis")

    isbn10 = norm if len(norm) == 10 else isbn13_to_isbn10(norm)
    if not isbn10:
        return ProviderResult(source.id, source_name, "not_found", "ISBN-10 non convertible (préfixe non 978)")

    for region_code, region_label in AMAZON_REGIONS:
        url = f"https://images-na.ssl-images-amazon.com/images/P/{isbn10}.{region_code}.LZZZZZZZ.jpg"
        candidate = CoverCandidate(
            url=url,
            source=source.id,
            label=f"{region_label} ({isbn10})",
        )
        probed = await probe_cover_candidate(client, candidate, timeout_seconds=min(timeout_seconds, 10))
        if probed is not None:
            return ProviderResult(
                source_id=source.id,
                source_name=source_name,
                status="ok",
                message=f"Couverture trouvée ({probed.width}×{probed.height})",
                duration_ms=int((time.monotonic() - start) * 1000),
                covers=[probed],
            )

    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status="not_found",
        message="Aucune couverture disponible",
        duration_ms=int((time.monotonic() - start) * 1000),
    )
