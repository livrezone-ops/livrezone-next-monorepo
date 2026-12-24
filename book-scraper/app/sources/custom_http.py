import time
from typing import Any, Optional
from urllib.parse import quote_plus, urljoin

import httpx
from bs4 import BeautifulSoup

from ..isbn import isbn13_to_isbn10, to_isbn13
from ..schemas import BookMetadata, CoverCandidate, SourceEntry
from .base import (
    ProviderResult,
    ensure_safe_public_url,
    is_antibot_response,
    normalize_date_str,
    normalize_lang_code,
)


def _render_url_template(
    template: str,
    isbn: Optional[str],
    title: Optional[str],
    author: Optional[str],
) -> str:
    isbn13 = to_isbn13(isbn) or ""
    isbn10 = isbn13_to_isbn10(isbn13) if isbn13 else ""
    return (
        template.replace("{isbn}", quote_plus(isbn or ""))
        .replace("{isbn13}", quote_plus(isbn13))
        .replace("{isbn10}", quote_plus(isbn10 or ""))
        .replace("{title}", quote_plus(title or ""))
        .replace("{author}", quote_plus(author or ""))
    )


def _get_json_path(obj: Any, path: str) -> Any:
    curr = obj
    for part in path.split("."):
        if curr is None:
            return None
        if isinstance(curr, list) and part.isdigit():
            idx = int(part)
            curr = curr[idx] if 0 <= idx < len(curr) else None
        elif isinstance(curr, dict):
            curr = curr.get(part)
        else:
            return None
    return curr


def _extract_html_selector(soup: BeautifulSoup, selector: str, base_url: str) -> Optional[str]:
    if not selector:
        return None
    attr = None
    css = selector
    if "@" in selector:
        css, attr = selector.rsplit("@", 1)
    el = soup.select_one(css.strip())
    if not el:
        return None
    if attr:
        val = el.get(attr.strip())
        if not val:
            return None
        val_str = str(val).strip()
        if attr.strip() in ("src", "href"):
            return urljoin(base_url, val_str)
        return val_str
    return el.get_text(" ", strip=True)


async def fetch_custom_http(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    title: Optional[str],
    author: Optional[str],
    timeout_seconds: int = 15,
) -> ProviderResult:
    """
    Execute an admin-configured custom public JSON or HTML source.
    Stops immediately and reports blocked_antibot if an anti-bot or CAPTCHA challenge is encountered.
    """
    start = time.monotonic()
    source_name = source.name or source.id

    if not source.url_template:
        return ProviderResult(source.id, source_name, "error", "url_template manquante")

    target_url = _render_url_template(source.url_template, isbn, title, author)
    if not await ensure_safe_public_url(target_url):
        return ProviderResult(
            source.id,
            source_name,
            "error",
            "URL bloquée par la politique de sécurité (SSRF)",
            int((time.monotonic() - start) * 1000),
        )

    headers = {
        "User-Agent": "LivrezoneBookScraper/1.0 (+https://livrezone.com)",
        **source.headers,
    }
    if source.api_key and "Authorization" not in headers:
        headers["Authorization"] = f"Bearer {source.api_key}"

    try:
        resp = await client.get(
            target_url,
            headers=headers,
            timeout=timeout_seconds,
            follow_redirects=True,
        )
    except httpx.HTTPError as exc:
        return ProviderResult(
            source.id,
            source_name,
            "error",
            f"Erreur réseau : {exc}",
            int((time.monotonic() - start) * 1000),
        )

    if is_antibot_response(resp.status_code, str(resp.url), resp.text):
        return ProviderResult(
            source.id,
            source_name,
            "blocked_antibot",
            "Source protégée par une vérification anti-bot / CAPTCHA (non contournable automatiquement)",
            int((time.monotonic() - start) * 1000),
        )

    if resp.status_code == 404:
        return ProviderResult(
            source.id, source_name, "not_found", "HTTP 404", int((time.monotonic() - start) * 1000)
        )
    if resp.status_code == 429:
        return ProviderResult(
            source.id, source_name, "rate_limited", "HTTP 429", int((time.monotonic() - start) * 1000)
        )
    if resp.status_code != 200:
        return ProviderResult(
            source.id,
            source_name,
            "error",
            f"HTTP {resp.status_code}",
            int((time.monotonic() - start) * 1000),
        )

    sel = source.selectors or {}
    extracted: dict[str, Any] = {}

    if source.type == "custom_json":
        try:
            payload = resp.json()
        except ValueError:
            return ProviderResult(
                source.id, source_name, "error", "Réponse JSON invalide", int((time.monotonic() - start) * 1000)
            )
        for field_name, path in sel.items():
            extracted[field_name] = _get_json_path(payload, path)
    else:
        soup = BeautifulSoup(resp.text, "lxml")
        for field_name, css_sel in sel.items():
            extracted[field_name] = _extract_html_selector(soup, css_sel, str(resp.url))

    raw_authors = extracted.get("authors")
    if isinstance(raw_authors, list):
        authors = [str(a).strip() for a in raw_authors if str(a).strip()]
    elif isinstance(raw_authors, str) and raw_authors.strip():
        authors = [a.strip() for a in raw_authors.split(",") if a.strip()]
    else:
        authors = []

    raw_pages = extracted.get("page_count")
    page_count = int(raw_pages) if str(raw_pages or "").isdigit() else None

    cover_url = extracted.get("cover_url")
    covers = (
        [CoverCandidate(url=str(cover_url).strip(), source=source.id, label=source_name)]
        if cover_url and "no-image" not in str(cover_url).lower()
        else []
    )

    title_val = str(extracted.get("title") or "").strip() or None
    if not title_val and not covers:
        return ProviderResult(
            source.id,
            source_name,
            "not_found",
            "Aucun champ extrait avec les sélecteurs configurés",
            int((time.monotonic() - start) * 1000),
        )

    metadata = BookMetadata(
        isbn_13=to_isbn13(isbn),
        title=title_val,
        authors=authors,
        publisher=str(extracted.get("publisher") or "").strip() or None,
        publication_date=normalize_date_str(extracted.get("publication_date")),
        description=str(extracted.get("description") or "").strip() or None,
        page_count=page_count,
        language_code=normalize_lang_code(extracted.get("language")),
        metadata_source=source.id,
        metadata_sources=[source.id],
    )

    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status="ok",
        message="Données extraites",
        duration_ms=int((time.monotonic() - start) * 1000),
        metadata=metadata,
        covers=covers,
    )
