import asyncio
from typing import Optional

import httpx

from .covers import dedupe_and_probe_covers
from .isbn import normalize_isbn, to_isbn13
from .schemas import (
    BookMetadata,
    CoverCandidate,
    CoversRequest,
    CoversResponse,
    LookupRequest,
    LookupResponse,
    SourceEntry,
    SourceStatus,
)
from .sources.amazon_covers import fetch_amazon_covers
from .sources.apple_books import fetch_apple_books
from .sources.base import ProviderResult
from .sources.bnf_sru import fetch_bnf_sru
from .sources.custom_http import fetch_custom_http
from .sources.google_books import fetch_google_books
from .sources.loc_sru import fetch_loc_sru
from .sources.open_library import fetch_open_library
from .sources.sudoc_abes import fetch_sudoc_abes

DEFAULT_SOURCES: list[SourceEntry] = [
    SourceEntry(id="google_books", name="Google Books API", enabled=True, priority=10, type="native"),
    SourceEntry(id="open_library", name="Open Library", enabled=True, priority=20, type="native"),
    SourceEntry(id="sudoc_abes", name="SUDOC (ABES)", enabled=True, priority=25, type="native"),
    SourceEntry(id="bnf_sru", name="BnF Catalogue (SRU)", enabled=True, priority=30, type="native"),
    SourceEntry(id="amazon_covers", name="Amazon Covers CDN", enabled=True, priority=35, type="native"),
    SourceEntry(id="apple_books", name="Apple Books (Couvertures HD)", enabled=True, priority=40, type="native"),
    SourceEntry(id="loc_sru", name="Library of Congress (SRU)", enabled=True, priority=50, type="native"),
]


async def _run_source(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    title: Optional[str],
    author: Optional[str],
    google_api_key: Optional[str],
    timeout_seconds: int,
    covers_mode: bool,
) -> ProviderResult:
    if not source.enabled:
        return ProviderResult(source.id, source.name or source.id, "disabled", "Source désactivée")

    if source.type in ("custom_json", "custom_html"):
        return await fetch_custom_http(client, source, isbn, title, author, timeout_seconds)

    if source.id == "google_books":
        return await fetch_google_books(
            client, source, isbn, title, author, google_api_key, timeout_seconds, covers_mode=covers_mode
        )
    if source.id == "open_library":
        return await fetch_open_library(
            client, source, isbn, title, author, timeout_seconds, covers_mode=covers_mode
        )
    if source.id == "sudoc_abes":
        return await fetch_sudoc_abes(client, source, isbn, timeout_seconds)
    if source.id == "bnf_sru":
        return await fetch_bnf_sru(client, source, isbn, title, timeout_seconds)
    if source.id == "amazon_covers":
        return await fetch_amazon_covers(client, source, isbn, timeout_seconds)
    if source.id == "apple_books":
        return await fetch_apple_books(
            client, source, isbn, title, author, timeout_seconds, covers_mode=covers_mode
        )
    if source.id == "loc_sru":
        return await fetch_loc_sru(client, source, isbn, title, timeout_seconds)

    return ProviderResult(source.id, source.name or source.id, "error", f"Source inconnue : {source.id}")


def _merge_metadata(results: list[ProviderResult], requested_isbn: Optional[str]) -> BookMetadata:
    merged = BookMetadata(isbn_13=to_isbn13(requested_isbn))
    sources_used: list[str] = []

    best_desc = ""
    for res in results:
        if not res.metadata:
            continue
        m = res.metadata
        if m.title or m.authors or m.publisher or m.description:
            sources_used.append(res.source_id)

        if not merged.isbn_13 and m.isbn_13:
            merged.isbn_13 = m.isbn_13
        if not merged.isbn_10 and m.isbn_10:
            merged.isbn_10 = m.isbn_10
        if not merged.title and m.title:
            merged.title = m.title
            merged.subtitle = m.subtitle
        if not merged.authors and m.authors:
            merged.authors = m.authors
        if not merged.publisher and m.publisher:
            merged.publisher = m.publisher
        if not merged.publication_date and m.publication_date:
            merged.publication_date = m.publication_date
        if not merged.page_count and m.page_count:
            merged.page_count = m.page_count
        if not merged.language_code and m.language_code:
            merged.language_code = m.language_code
        if not merged.indicative_price and m.indicative_price:
            merged.indicative_price = m.indicative_price
            merged.indicative_price_currency = m.indicative_price_currency
        if m.categories:
            existing = set(merged.categories)
            for cat in m.categories:
                if cat not in existing:
                    merged.categories.append(cat)
                    existing.add(cat)
        if m.description and len(m.description.strip()) > len(best_desc):
            best_desc = m.description.strip()

    merged.description = best_desc or None
    merged.metadata_sources = list(dict.fromkeys(sources_used))
    merged.metadata_source = merged.metadata_sources[0] if merged.metadata_sources else None
    return merged


async def run_lookup(req: LookupRequest) -> LookupResponse:
    """Query configured providers in parallel and aggregate metadata + verified HD covers."""
    isbn = normalize_isbn(req.isbn)
    sources = sorted(req.sources or DEFAULT_SOURCES, key=lambda s: s.priority)

    async with httpx.AsyncClient(follow_redirects=True) as client:
        results = await asyncio.gather(
            *(
                _run_source(
                    client,
                    src,
                    isbn,
                    req.title,
                    req.author,
                    req.tokens.google_books_api_key,
                    req.timeout_seconds,
                    covers_mode=False,
                )
                for src in sources
            )
        )

        raw_covers: list[CoverCandidate] = []
        statuses: list[SourceStatus] = []
        for res in results:
            statuses.append(
                SourceStatus(
                    source=res.source_id,
                    name=res.source_name,
                    status=res.status,
                    message=res.message,
                    duration_ms=res.duration_ms,
                )
            )
            raw_covers.extend(res.covers)

        merged = _merge_metadata(results, isbn)
        covers = await dedupe_and_probe_covers(
            client, raw_covers, probe=req.probe_covers, timeout_seconds=min(req.timeout_seconds, 12)
        )

    found = bool(merged.title or covers)
    return LookupResponse(found=found, metadata=merged, covers=covers, sources_status=statuses)


async def run_covers_search(req: CoversRequest) -> CoversResponse:
    """Search for alternative cover candidates across configured providers using ISBN and/or title/author."""
    isbn = normalize_isbn(req.isbn)
    sources = sorted(req.sources or DEFAULT_SOURCES, key=lambda s: s.priority)

    async with httpx.AsyncClient(follow_redirects=True) as client:
        results = await asyncio.gather(
            *(
                _run_source(
                    client,
                    src,
                    isbn,
                    req.title,
                    req.author,
                    req.tokens.google_books_api_key,
                    req.timeout_seconds,
                    covers_mode=True,
                )
                for src in sources
            )
        )

        raw_covers: list[CoverCandidate] = []
        statuses: list[SourceStatus] = []
        for res in results:
            statuses.append(
                SourceStatus(
                    source=res.source_id,
                    name=res.source_name,
                    status=res.status,
                    message=res.message,
                    duration_ms=res.duration_ms,
                )
            )
            raw_covers.extend(res.covers)

        covers = await dedupe_and_probe_covers(
            client, raw_covers, probe=True, timeout_seconds=min(req.timeout_seconds, 12)
        )

    return CoversResponse(covers=covers, sources_status=statuses)
