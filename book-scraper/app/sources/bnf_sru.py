import re
import time
from typing import Optional

import httpx
from lxml import etree

from ..isbn import to_isbn13
from ..schemas import BookMetadata, SourceEntry
from .base import ProviderResult, normalize_date_str, normalize_lang_code

BNF_SRU_URL = "https://catalogue.bnf.fr/api/SRU"
NS = {
    "srw": "http://www.loc.gov/zing/srw/",
    "dc": "http://purl.org/dc/elements/1.1/",
}


def _clean_bnf_title(raw_title: str) -> tuple[str, Optional[str]]:
    # Format BnF fréquent : "Titre : sous-titre / Auteur ; [préface ...]"
    without_resp = raw_title.split(" / ", 1)[0].strip()
    if " : " in without_resp:
        main, sub = without_resp.split(" : ", 1)
        return main.strip(), sub.strip()
    return without_resp, None


def _clean_bnf_creator(raw_creator: str) -> str:
    # Ex: "Dupeyrat, Pascal (1958-....). Auteur du texte" -> "Pascal Dupeyrat"
    cleaned = re.sub(r"\.\s*Auteur.*$", "", raw_creator, flags=re.IGNORECASE).strip()
    cleaned = re.sub(r"\s*\([^)]*\d{4}[^)]*\)\s*", "", cleaned).strip()
    if "," in cleaned:
        parts = [p.strip() for p in cleaned.split(",", 1)]
        if len(parts) == 2 and parts[0] and parts[1]:
            return f"{parts[1]} {parts[0]}"
    return cleaned


def _clean_bnf_publisher(raw_pub: str) -> str:
    # Ex: "Jacques-Marie Laffont éditeur (Neuilly-sur-Seine)" -> "Jacques-Marie Laffont éditeur"
    return re.sub(r"\s*\([^)]+\)\s*$", "", raw_pub).strip()


async def fetch_bnf_sru(
    client: httpx.AsyncClient,
    source: SourceEntry,
    isbn: Optional[str],
    title: Optional[str],
    timeout_seconds: int = 15,
) -> ProviderResult:
    """Query Bibliothèque nationale de France (BnF) public SRU API (Dublin Core XML)."""
    start = time.monotonic()
    source_name = source.name or "BnF Catalogue (SRU)"

    if isbn:
        query = f'bib.isbn all "{isbn}"'
    elif title:
        safe_title = title.replace('"', "").strip()
        query = f'bib.title all "{safe_title}"'
    else:
        return ProviderResult(source.id, source_name, "not_found", "Aucun critère fourni")

    try:
        resp = await client.get(
            BNF_SRU_URL,
            params={
                "version": "1.2",
                "operation": "searchRetrieve",
                "query": query,
                "recordSchema": "dublincore",
                "maximumRecords": 1,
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
    except httpx.HTTPError as exc:
        return ProviderResult(
            source.id,
            source_name,
            "error",
            f"Erreur réseau BnF : {exc}",
            int((time.monotonic() - start) * 1000),
        )

    try:
        parser = etree.XMLParser(resolve_entities=False, no_network=True)
        root = etree.fromstring(resp.content, parser=parser)
    except etree.XMLSyntaxError as exc:
        return ProviderResult(
            source.id,
            source_name,
            "error",
            f"XML BnF invalide : {exc}",
            int((time.monotonic() - start) * 1000),
        )

    records = root.xpath("//srw:recordData", namespaces=NS)
    if not records:
        return ProviderResult(
            source.id,
            source_name,
            "not_found",
            "Aucune notice BnF",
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

    clean_title, subtitle = _clean_bnf_title(raw_titles[0])
    creators = [
        _clean_bnf_creator(el.text)
        for el in rec.xpath(".//dc:creator", namespaces=NS)
        if el.text and el.text.strip()
    ]
    publishers = [
        _clean_bnf_publisher(el.text)
        for el in rec.xpath(".//dc:publisher", namespaces=NS)
        if el.text and el.text.strip()
    ]
    dates = [el.text.strip() for el in rec.xpath(".//dc:date", namespaces=NS) if el.text]
    descs = [el.text.strip() for el in rec.xpath(".//dc:description", namespaces=NS) if el.text]
    langs = [el.text.strip() for el in rec.xpath(".//dc:language", namespaces=NS) if el.text]
    subjects = [el.text.strip() for el in rec.xpath(".//dc:subject", namespaces=NS) if el.text]

    lang_code = None
    for l_val in langs:
        code = normalize_lang_code(l_val)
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
        categories=subjects[:8],
        metadata_source=source.id,
        metadata_sources=[source.id],
    )

    return ProviderResult(
        source_id=source.id,
        source_name=source_name,
        status="ok",
        message="Notice BnF trouvée",
        duration_ms=int((time.monotonic() - start) * 1000),
        metadata=metadata,
    )
