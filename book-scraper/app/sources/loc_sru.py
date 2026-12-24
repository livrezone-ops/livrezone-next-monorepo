import re
import time
import unicodedata
from typing import Optional

import httpx
from lxml import etree

from ..isbn import to_isbn13
from ..schemas import BookMetadata, SourceEntry
from .base import ProviderResult, normalize_date_str, normalize_lang_code

LOC_SRU_URL = "https://lx2.loc.gov/sru/lcdb"
NS = {
    "zs": "http://www.loc.gov/zing/srw/",
    "dc": "http://purl.org/dc/elements/1.1/",
}


def _clean_loc_title(raw: str) -> tuple[str, Optional[str]]:
    text = unicodedata.normalize("NFC", raw).strip().rstrip("/").strip()
    if " : " in text:
        main, sub = text.split(" : ", 1)
        return main.strip(), sub.strip()
    return text, None


def _clean_loc_creator(raw: str) -> str:
    # Ex: "Dostoyevsky, Fyodor, 1821-1881." -> "Fyodor Dostoyevsky"
    text = unicodedata.normalize("NFC", raw).strip().rstrip(".").strip()
    text = re.sub(r",?\s*\d{4}-(?:\d{4})?\s*$", "", text).strip().rstrip(",").strip()
    if "," in text:
        parts = [p.strip() for p in text.split(",", 1)]
        if len(parts) == 2 and parts[0] and parts[1]:
            return f"{parts[1]} {parts[0]}"
    return text


def _clean_loc_publisher(raw: str) -> str:
    # Ex: "London ; New York : Penguin," -> "Penguin"
    text = unicodedata.normalize("NFC", raw).strip().rstrip(",;.").strip()
    if " : " in text:
        return text.split(" : ", 1)[1].strip()
    return text


async def fetch_loc_sru(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    title: Optional[str],
    timeout_seconds: int = 15,
) -> ProviderResult:
    """Query US Library of Congress SRU public XML endpoint (HTTPS)."""
    start = time.monotonic()
    source_name = source.name or "Library of Congress (SRU)"

    if isbn:
        query = f"bath.isbn={isbn}"
    elif title:
        safe_title = title.replace('"', "").strip()
        query = f'dc.title="{safe_title}"'
    else:
        return ProviderResult(source.id, source_name, "not_found", "Aucun critère fourni")

    try:
        resp = await client.get(
            LOC_SRU_URL,
            params={
                "version": "1.1",
                "operation": "searchRetrieve",
                "query": query,
                "maximumRecords": 1,
                "recordSchema": "dc",
            },
            timeout=timeout_seconds,
        )
        if resp.status_code != 200:
            return ProviderResult(
                source.id,
                source_name,
                "error",
                f"HTTP {resp.status_code}",
                int((time.monotonic() - start) * 1000),
            )

        parser = etree.XMLParser(resolve_entities=False, no_network=True)
        root = etree.fromstring(resp.content, parser=parser)
    except (httpx.HTTPError, etree.XMLSyntaxError) as exc:
        return ProviderResult(
            source.id,
            source_name,
            "error",
            f"Erreur Library of Congress : {exc}",
            int((time.monotonic() - start) * 1000),
        )

    records = root.xpath("//zs:recordData", namespaces=NS)
    if not records:
        return ProviderResult(
            source.id,
            source_name,
            "not_found",
            "Aucune notice LoC",
            int((time.monotonic() - start) * 1000),
        )

    rec = records[0]
    raw_titles = [el.text.strip() for el in rec.xpath(".//dc:title", namespaces=NS) if el.text]
    if not raw_titles:
        return ProviderResult(
            source.id,
            source_name,
            "not_found",
            "Notice sans titre",
            int((time.monotonic() - start) * 1000),
        )

    clean_title, subtitle = _clean_loc_title(raw_titles[0])
    creators = [
        _clean_loc_creator(el.text)
        for el in rec.xpath(".//dc:creator", namespaces=NS)
        if el.text and el.text.strip()
    ]
    publishers = [
        _clean_loc_publisher(el.text)
        for el in rec.xpath(".//dc:publisher", namespaces=NS)
        if el.text and el.text.strip()
    ]
    dates = [el.text.strip() for el in rec.xpath(".//dc:date", namespaces=NS) if el.text]
    descs = [
        unicodedata.normalize("NFC", el.text.strip())
        for el in rec.xpath(".//dc:description", namespaces=NS)
        if el.text and el.text.strip()
    ]
    langs = [el.text.strip() for el in rec.xpath(".//dc:language", namespaces=NS) if el.text]
    subjects = [
        unicodedata.normalize("NFC", el.text.strip().rstrip("."))
        for el in rec.xpath(".//dc:subject", namespaces=NS)
        if el.text and el.text.strip()
    ]

    lang_code = None
    for lv in langs:
        code = normalize_lang_code(lv)
        if code:
            lang_code = code
            break

    metadata = BookMetadata(
        isbn_13=to_isbn13(isbn),
        title=clean_title,
        subtitle=subtitle,
        authors=list(dict.fromkeys([c for c in creators if c])),
        publisher=publishers[0] if publishers else None,
        publication_date=normalize_date_str(dates[0]) if dates else None,
        description="\n".join(descs) if descs else None,
        language_code=lang_code,
        categories=list(dict.fromkeys(subjects))[:8],
        metadata_source=source.id,
        metadata_sources=[source.id],
    )

    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status="ok",
        message="Notice Library of Congress trouvée",
        duration_ms=int((time.monotonic() - start) * 1000),
        metadata=metadata,
    )
