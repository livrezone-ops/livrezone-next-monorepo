import asyncio
import ipaddress
import re
import socket
from dataclasses import dataclass, field
from typing import Optional
from urllib.parse import urlparse

from ..schemas import BookMetadata, CoverCandidate, ProviderStatusKind


ANTIBOT_MARKERS = (
    "checking your browser",
    "cf-browser-verification",
    "g-recaptcha",
    "please verify you are a human",
    "hcaptcha",
    "turnstile",
    "access denied",
)


@dataclass
class ProviderResult:
    source_id: str
    source_name: str
    status: ProviderStatusKind = "not_found"
    message: str = ""
    duration_ms: int = 0
    metadata: Optional[BookMetadata] = None
    covers: list[CoverCandidate] = field(default_factory=list)


def is_antibot_response(status_code: int, final_url: str, body_text: str) -> bool:
    """Detect whether an HTTP response is gated by an anti-bot or CAPTCHA challenge."""
    if status_code in (403, 429) and any(m in body_text.lower() for m in ANTIBOT_MARKERS):
        return True
    lower = body_text[:12000].lower()
    if any(marker in lower for marker in ANTIBOT_MARKERS):
        return True
    if "welcome" in urlparse(final_url).path.lower() and "recaptcha" in lower:
        return True
    return False


def is_safe_public_url(url: str) -> bool:
    """Block non-HTTP(S) schemes and loopback/private/link-local addresses (SSRF defense)."""
    try:
        parsed = urlparse(url)
    except Exception:
        return False

    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False

    host = parsed.hostname.strip().lower()
    if host in ("localhost", "localhost.localdomain"):
        return False

    try:
        addr = ipaddress.ip_address(host)
        return not (
            addr.is_private
            or addr.is_loopback
            or addr.is_link_local
            or addr.is_multicast
            or addr.is_reserved
        )
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(host, None)
        for info in infos:
            ip_str = info[4][0]
            addr = ipaddress.ip_address(ip_str)
            if (
                addr.is_private
                or addr.is_loopback
                or addr.is_link_local
                or addr.is_multicast
                or addr.is_reserved
            ):
                return False
    except socket.gaierror:
        return False

    return True


async def ensure_safe_public_url(url: str) -> bool:
    """Async wrapper for SSRF URL validation without blocking the event loop."""
    return await asyncio.to_thread(is_safe_public_url, url)


def normalize_date_str(raw: Optional[str]) -> Optional[str]:
    """Convert YYYY, YYYY-MM, or YYYY-MM-DD into YYYY-MM-DD when possible."""
    if not raw:
        return None
    s = str(raw).strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return s
    if re.fullmatch(r"\d{4}-\d{2}", s):
        return f"{s}-01"
    m = re.search(r"\b(1[89]\d{2}|20\d{2})\b", s)
    if m:
        return f"{m.group(1)}-01-01"
    return None


def normalize_lang_code(raw: Optional[str]) -> Optional[str]:
    """Map ISO-639-2 / English names to 2-letter ISO-639-1 codes matching Livrezone languages."""
    if not raw:
        return None
    val = str(raw).strip().lower()
    mapping = {
        "fre": "fr",
        "fra": "fr",
        "fr": "fr",
        "french": "fr",
        "français": "fr",
        "ara": "ar",
        "ar": "ar",
        "arabic": "ar",
        "arabe": "ar",
        "eng": "en",
        "en": "en",
        "english": "en",
        "anglais": "en",
        "spa": "es",
        "es": "es",
        "spanish": "es",
        "espagnol": "es",
        "ger": "de",
        "deu": "de",
        "de": "de",
        "ita": "it",
        "it": "it",
    }
    if val in mapping:
        return mapping[val]
    if len(val) >= 2 and val[:2].isalpha():
        return val[:2]
    return None
