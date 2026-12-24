import time
from typing import Optional

import httpx

from ..isbn import equivalent_isbns, normalize_isbn, to_isbn13
from ..schemas import BookMetadata, CoverCandidate, SourceEntry
from .base import ProviderResult, normalize_date_str, normalize_lang_code

OL_BOOKS_URL = "https://openlibrary.org/api/books"
OL_SEARCH_URL = "https://openlibrary.org/search.json"


async def fetch_open_library(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    title: Optional[str],
    author: Optional[str],
    timeout_seconds: int = 15,
    covers_mode: bool = False,
) -> ProviderResult:
    """Query Open Library Books API and Covers service."""
    start = time.monotonic()
    source_name = source.name or "Open Library"
    covers: list[CoverCandidate] = []
    metadata: Optional[BookMetadata] = None

    if isbn:
        for eq in sorted(equivalent_isbns(isbn)):
            covers.append(
                CoverCandidate(
                    url=f"https://covers.openlibrary.org/b/isbn/{eq}-L.jpg?default=false",
                    source=source.id,
                    label=f"Open Library ISBN ({eq})",
                )
            )

        try:
            resp = await client.get(
                OL_BOOKS_URL,
                params={"bibkeys": f"ISBN:{isbn}", "format": "json", "jscmd": "data"},
                timeout=timeout_seconds,
            )
            if resp.status_code == 200:
                data = resp.json()
                entry = data.get(f"ISBN:{isbn}")
                if isinstance(entry, dict) and entry:
                    identifiers = entry.get("identifiers") or {}
                    isbn13_list = identifiers.get("isbn_13") or []
                    isbn10_list = identifiers.get("isbn_10") or []
                    isbn_13 = normalize_isbn(isbn13_list[0]) if isbn13_list else to_isbn13(isbn)
                    isbn_10 = normalize_isbn(isbn10_list[0]) if isbn10_list else None

                    authors = [
                        str(a.get("name")).strip()
                        for a in (entry.get("authors") or [])
                        if isinstance(a, dict) and a.get("name")
                    ]
                    publishers = [
                        str(p.get("name")).strip()
                        for p in (entry.get("publishers") or [])
                        if isinstance(p, dict) and p.get("name")
                    ]
                    subjects = [
                        str(s.get("name")).strip()
                        for s in (entry.get("subjects") or [])[:8]
                        if isinstance(s, dict) and s.get("name")
                    ]
                    ol_cover = entry.get("cover") or {}
                    for size_key in ("large", "medium"):
                        raw_cover_url = ol_cover.get(size_key)
                        if raw_cover_url:
                            cover_url = str(raw_cover_url)
                            if "covers.openlibrary.org" in cover_url and "default=" not in cover_url:
                                sep = "&" if "?" in cover_url else "?"
                                cover_url = f"{cover_url}{sep}default=false"
                            covers.append(
                                CoverCandidate(
                                    url=cover_url,
                                    source=source.id,
                                    label=f"Open Library ({size_key})",
                                )
                            )

                    notes = entry.get("notes")
                    if isinstance(notes, dict):
                        notes = notes.get("value")

                    metadata = BookMetadata(
                        isbn_13=isbn_13,
                        isbn_10=isbn_10,
                        title=entry.get("title"),
                        subtitle=entry.get("subtitle"),
                        authors=authors,
                        publisher=publishers[0] if publishers else None,
                        publication_date=normalize_date_str(entry.get("publish_date")),
                        description=str(notes).strip() if notes else None,
                        page_count=entry.get("number_of_pages"),
                        categories=subjects,
                        metadata_source=source.id,
                        metadata_sources=[source.id],
                    )
        except httpx.HTTPError as exc:
            return ProviderResult(
                source.id,
                source_name,
                "error",
                f"Erreur Open Library : {exc}",
                int((time.monotonic() - start) * 1000),
            )

    # Search Open Library editions when looking for covers or missing metadata by title
    if (covers_mode or not metadata) and (title or isbn):
        search_params: dict[str, str | int] = {"limit": 6}
        if isbn and not covers_mode:
            search_params["isbn"] = isbn
        elif title:
            search_params["title"] = title.strip()
            if author:
                search_params["author"] = author.strip()
        elif isbn:
            search_params["q"] = isbn

        try:
            s_resp = await client.get(OL_SEARCH_URL, params=search_params, timeout=timeout_seconds)
            if s_resp.status_code == 200:
                docs = (s_resp.json() or {}).get("docs") or []
                for doc in docs:
                    cover_i = doc.get("cover_i")
                    if cover_i:
                        covers.append(
                            CoverCandidate(
                                url=f"https://covers.openlibrary.org/b/id/{cover_i}-L.jpg?default=false",
                                source=source.id,
                                label=f"Open Library edition #{cover_i}",
                            )
                        )
                if not metadata and docs:
                    d0 = docs[0]
                    langs = d0.get("language") or []
                    metadata = BookMetadata(
                        isbn_13=to_isbn13(isbn),
                        title=d0.get("title"),
                        authors=[str(a).strip() for a in (d0.get("author_name") or []) if str(a).strip()],
                        publisher=(d0.get("publisher") or [None])[0],
                        publication_date=normalize_date_str(
                            str(d0.get("first_publish_year")) if d0.get("first_publish_year") else None
                        ),
                        language_code=normalize_lang_code(langs[0]) if langs else None,
                        metadata_source=source.id,
                        metadata_sources=[source.id],
                    )
        except httpx.HTTPError:
            pass

    found = bool(metadata and metadata.title)
    status = "ok" if (found or (covers_mode and covers)) else "not_found"
    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status=status,
        message="Fiche trouvée" if found else "Aucune fiche",
        duration_ms=int((time.monotonic() - start) * 1000),
        metadata=metadata,
        covers=covers,
    )
