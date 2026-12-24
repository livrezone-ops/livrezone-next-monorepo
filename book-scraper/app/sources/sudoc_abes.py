import re
import time
import unicodedata
from typing import Optional

import httpx
from lxml import etree

from ..isbn import to_isbn13
from ..schemas import BookMetadata, SourceEntry
from .base import ProviderResult, normalize_date_str, normalize_lang_code

SUDOC_ISBN2PPN_URL = "https://www.sudoc.fr/services/isbn2ppn/{isbn}"
SUDOC_RECORD_XML_URL = "https://www.sudoc.fr/{ppn}.xml"


def _subfields(record: etree._Element, tag: str, code: str) -> list[str]:
    vals: list[str] = []
    for df in record.xpath(f".//datafield[@tag='{tag}']"):
        for sf in df.xpath(f"./subfield[@code='{code}']"):
            if sf.text and sf.text.strip():
                vals.append(unicodedata.normalize("NFC", sf.text.strip()))
    return vals


def _parse_sudoc_authors(record: etree._Element) -> list[str]:
    authors: list[str] = []
    for tag in ("700", "701", "702"):
        for df in record.xpath(f".//datafield[@tag='{tag}']"):
            role_codes = [sf.text.strip() for sf in df.xpath("./subfield[@code='4']") if sf.text]
            # En UNIMARC, 702 avec rôle préfacier/traducteur reste secondaire : on privilégie 700/701 ou rôle 070 (auteur)
            if tag == "702" and role_codes and "070" not in role_codes:
                continue
            last_name = next((sf.text.strip() for sf in df.xpath("./subfield[@code='a']") if sf.text), "")
            first_name = next((sf.text.strip() for sf in df.xpath("./subfield[@code='b']") if sf.text), "")
            full = f"{first_name} {last_name}".strip() if first_name else last_name
            if full:
                authors.append(unicodedata.normalize("NFC", full))
    return list(dict.fromkeys(authors))


def _parse_sudoc_price(record: etree._Element) -> tuple[Optional[float], Optional[str]]:
    for raw in _subfields(record, "010", "d"):
        m = re.search(r"(\d+(?:[.,]\d+)?)\s*(EUR|USD|MAD|GBP|CHF)?", raw, flags=re.IGNORECASE)
        if m:
            amount = float(m.group(1).replace(",", "."))
            currency = m.group(2).upper() if m.group(2) else None
            return amount, currency
    return None, None


async def fetch_sudoc_abes(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    timeout_seconds: int = 15,
) -> ProviderResult:
    """Query French academic catalog SUDOC (ABES) via isbn2ppn + UNIMARC XML."""
    start = time.monotonic()
    source_name = source.name or "SUDOC (ABES)"

    if not isbn:
        return ProviderResult(source.id, source_name, "not_found", "ISBN requis")

    try:
        ppn_resp = await client.get(
            SUDOC_ISBN2PPN_URL.format(isbn=isbn),
            timeout=timeout_seconds,
        )
        if ppn_resp.status_code == 404:
            return ProviderResult(
                source.id, source_name, "not_found", "Absent du SUDOC", int((time.monotonic() - start) * 1000)
            )
        if ppn_resp.status_code != 200:
            return ProviderResult(
                source.id,
                source_name,
                "error",
                f"HTTP {ppn_resp.status_code}",
                int((time.monotonic() - start) * 1000),
            )

        parser = etree.XMLParser(resolve_entities=False, no_network=True)
        ppn_root = etree.fromstring(ppn_resp.content, parser=parser)
        ppn_nodes = ppn_root.xpath("//ppn/text()")
        if not ppn_nodes:
            return ProviderResult(
                source.id, source_name, "not_found", "Aucun PPN trouvé", int((time.monotonic() - start) * 1000)
            )

        ppn = str(ppn_nodes[0]).strip()
        rec_resp = await client.get(SUDOC_RECORD_XML_URL.format(ppn=ppn), timeout=timeout_seconds)
        if rec_resp.status_code != 200:
            return ProviderResult(
                source.id,
                source_name,
                "error",
                f"Notice {ppn} HTTP {rec_resp.status_code}",
                int((time.monotonic() - start) * 1000),
            )
        record = etree.fromstring(rec_resp.content, parser=parser)
    except (httpx.HTTPError, etree.XMLSyntaxError) as exc:
        return ProviderResult(
            source.id,
            source_name,
            "error",
            f"Erreur SUDOC : {exc}",
            int((time.monotonic() - start) * 1000),
        )

    titles = _subfields(record, "200", "a")
    if not titles:
        return ProviderResult(
            source.id, source_name, "not_found", "Notice sans titre", int((time.monotonic() - start) * 1000)
        )

    subtitles = _subfields(record, "200", "e")
    authors = _parse_sudoc_authors(record)
    if not authors:
        resp_f = _subfields(record, "200", "f")
        if resp_f:
            authors = [resp_f[0]]

    publishers = _subfields(record, "214", "c") or _subfields(record, "210", "c")
    pub_dates = _subfields(record, "214", "d") or _subfields(record, "210", "d")
    pages_raw = " ".join(_subfields(record, "215", "a"))
    pages_match = re.search(r"(\d+)\s*p(?:ages|\.)?", pages_raw, flags=re.IGNORECASE)
    page_count = int(pages_match.group(1)) if pages_match else None

    descriptions = _subfields(record, "330", "a") or _subfields(record, "300", "a")
    langs = _subfields(record, "101", "a")
    subjects = _subfields(record, "606", "a")
    price, currency = _parse_sudoc_price(record)

    metadata = BookMetadata(
        isbn_13=to_isbn13(isbn),
        title=titles[0],
        subtitle=subtitles[0] if subtitles else None,
        authors=authors,
        publisher=publishers[0] if publishers else None,
        publication_date=normalize_date_str(pub_dates[0]) if pub_dates else None,
        description="\n\n".join(descriptions) if descriptions else None,
        page_count=page_count,
        language_code=normalize_lang_code(langs[0]) if langs else None,
        categories=list(dict.fromkeys(subjects))[:8],
        indicative_price=price,
        indicative_price_currency=currency,
        metadata_source=source.id,
        metadata_sources=[source.id],
    )

    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status="ok",
        message=f"Notice SUDOC {ppn} trouvée",
        duration_ms=int((time.monotonic() - start) * 1000),
        metadata=metadata,
    )
