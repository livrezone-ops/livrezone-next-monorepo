import time
from typing import Optional
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

import httpx

from ..isbn import equivalent_isbns, normalize_isbn, to_isbn13
from ..schemas import BookMetadata, CoverCandidate, SourceEntry
from .base import ProviderResult, normalize_date_str, normalize_lang_code

GOOGLE_VOLUMES_URL = "https://www.googleapis.com/books/v1/volumes"


def _upgrade_google_image_url(url: str, zoom: Optional[int] = None, strip_curl: bool = True) -> str:
    parsed = urlparse(url.replace("http://", "https://"))
    qs = parse_qs(parsed.query)
    if strip_curl:
        qs.pop("edge", None)
    if zoom is not None:
        qs["zoom"] = [str(zoom)]
    new_query = urlencode(qs, doseq=True)
    return urlunparse(parsed._replace(query=new_query))


def _extract_cover_candidates(volume_info: dict, source_id: str) -> list[CoverCandidate]:
    image_links = volume_info.get("imageLinks") or {}
    if not isinstance(image_links, dict):
        return []

    candidates: list[CoverCandidate] = []
    ordered_keys = ["extraLarge", "large", "medium", "small", "thumbnail", "smallThumbnail"]
    for key in ordered_keys:
        raw_url = image_links.get(key)
        if not raw_url:
            continue
        clean_url = _upgrade_google_image_url(str(raw_url), strip_curl=True)
        candidates.append(
            CoverCandidate(url=clean_url, source=source_id, label=f"Google Books ({key})")
        )

    # Google Books often exposes a cleaner higher-res image at zoom=0 when thumbnail exists
    thumb = image_links.get("thumbnail") or image_links.get("large")
    if thumb:
        for z in (0, 1):
            candidates.append(
                CoverCandidate(
                    url=_upgrade_google_image_url(str(thumb), zoom=z, strip_curl=True),
                    source=source_id,
                    label=f"Google Books (zoom={z})",
                )
            )
    return candidates


def _extract_isbns(volume_info: dict) -> tuple[Optional[str], Optional[str], set[str]]:
    isbn_13: Optional[str] = None
    isbn_10: Optional[str] = None
    found_set: set[str] = set()
    for ident in volume_info.get("industryIdentifiers") or []:
        norm = normalize_isbn(ident.get("identifier"))
        if not norm:
            continue
        found_set.add(norm)
        if len(norm) == 13 and not isbn_13:
            isbn_13 = norm
        elif len(norm) == 10 and not isbn_10:
            isbn_10 = norm
    if not isbn_13 and isbn_10:
        isbn_13 = to_isbn13(isbn_10)
    return isbn_13, isbn_10, found_set


def _pick_best_item(items: list[dict], requested_isbn: Optional[str]) -> Optional[dict]:
    if not items:
        return None
    if requested_isbn:
        req_eq = equivalent_isbns(requested_isbn)
        for item in items:
            _, _, item_isbns = _extract_isbns(item.get("volumeInfo") or {})
            if req_eq.intersection(item_isbns):
                return item
    return items[0]


async def fetch_google_books(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    title: Optional[str],
    author: Optional[str],
    api_key: Optional[str],
    timeout_seconds: int = 15,
    covers_mode: bool = False,
) -> ProviderResult:
    """Query Google Books Volumes API by ISBN or fallback title/author."""
    start = time.monotonic()
    source_name = source.name or "Google Books API"
    effective_key = source.api_key or api_key

    queries: list[str] = []
    if isbn:
        queries.append(f"isbn:{isbn}")
    if (covers_mode or not isbn) and title:
        q = f"intitle:{title.strip()}"
        if author:
            q += f" inauthor:{author.strip()}"
        queries.append(q)

    if not queries:
        return ProviderResult(source.id, source_name, "not_found", "Aucun critère fourni")

    all_items: list[dict] = []
    last_status = 0

    for query in queries:
        params: dict[str, str | int] = {
            "q": query,
            "maxResults": 8 if covers_mode else 10,
            "printType": "books",
            "projection": "full",
        }
        if effective_key:
            params["key"] = effective_key

        try:
            resp = await client.get(GOOGLE_VOLUMES_URL, params=params, timeout=timeout_seconds)
            last_status = resp.status_code
            if resp.status_code == 429:
                return ProviderResult(
                    source.id,
                    source_name,
                    "rate_limited",
                    "HTTP 429 : quota Google Books dépassé (ajoutez une GOOGLE_BOOKS_API_KEY)",
                    int((time.monotonic() - start) * 1000),
                )
            if resp.status_code != 200:
                continue
            payload = resp.json()
            items = payload.get("items") or []
            if items:
                all_items.extend(items)
                if not covers_mode and isbn:
                    break
        except httpx.HTTPError as exc:
            return ProviderResult(
                source.id,
                source_name,
                "error",
                f"Erreur réseau Google Books : {exc}",
                int((time.monotonic() - start) * 1000),
            )

    if not all_items:
        msg = "Aucun résultat" if last_status in (0, 200) else f"HTTP {last_status}"
        return ProviderResult(
            source.id,
            source_name,
            "not_found",
            msg,
            int((time.monotonic() - start) * 1000),
        )

    best = _pick_best_item(all_items, isbn)
    if not best:
        return ProviderResult(
            source.id,
            source_name,
            "not_found",
            "Aucun volume correspondant",
            int((time.monotonic() - start) * 1000),
        )

    # Fetch individual volume detail to unlock large/extraLarge imageLinks when present
    self_link = best.get("selfLink")
    if self_link:
        try:
            detail_params = {"key": effective_key} if effective_key else {}
            detail_resp = await client.get(self_link, params=detail_params, timeout=timeout_seconds)
            if detail_resp.status_code == 200:
                best = detail_resp.json()
        except httpx.HTTPError:
            pass

    vol = best.get("volumeInfo") or {}
    sale = best.get("saleInfo") or {}
    isbn_13, isbn_10, _ = _extract_isbns(vol)

    list_price = sale.get("listPrice") or sale.get("retailPrice") or {}
    metadata = BookMetadata(
        isbn_13=isbn_13 or to_isbn13(isbn),
        isbn_10=isbn_10,
        title=vol.get("title"),
        subtitle=vol.get("subtitle"),
        authors=[str(a).strip() for a in (vol.get("authors") or []) if str(a).strip()],
        publisher=vol.get("publisher"),
        publication_date=normalize_date_str(vol.get("publishedDate")),
        description=vol.get("description"),
        page_count=vol.get("pageCount"),
        language_code=normalize_lang_code(vol.get("language")),
        categories=[str(c).strip() for c in (vol.get("categories") or []) if str(c).strip()],
        indicative_price=list_price.get("amount"),
        indicative_price_currency=list_price.get("currencyCode"),
        metadata_source=source.id,
        metadata_sources=[source.id],
    )

    covers: list[CoverCandidate] = _extract_cover_candidates(vol, source.id)
    if covers_mode:
        for extra in all_items[:5]:
            if extra.get("id") != best.get("id"):
                covers.extend(_extract_cover_candidates(extra.get("volumeInfo") or {}, source.id))

    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status="ok",
        message="Métadonnées récupérées" if metadata.title else "Couvertures récupérées",
        duration_ms=int((time.monotonic() - start) * 1000),
        metadata=metadata,
        covers=covers,
    )
