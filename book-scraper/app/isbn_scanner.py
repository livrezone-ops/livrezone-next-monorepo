import io
import re
from typing import Any, Literal

import pytesseract
import zxingcpp
from PIL import Image, ImageFilter, ImageOps

from .isbn import is_valid_isbn, normalize_isbn, to_isbn13

MAX_IMAGE_SIDE = 1800

_ISBN_CANDIDATE_RE = re.compile(
    r"(?<![0-9])(?:(?:97[89]|2[0-9]{2}|611)[\s\-–—._]?(?:[0-9][\s\-–—._]?){9}[0-9]|(?:[0-9][\s\-–—._]?){9}[0-9Xx])(?![0-9Xx])"
)
_ISBN_LINE_RE = re.compile(r"ISBN[\s:\-130]*([0-9Xx\s\-–—._]{10,24})", re.IGNORECASE)
_CLEAN_LINE_RE = re.compile(r"\s+")


def _resize_if_needed(img: Image.Image) -> Image.Image:
    w, h = img.size
    longest = max(w, h)
    if longest <= MAX_IMAGE_SIDE:
        return img
    scale = MAX_IMAGE_SIDE / float(longest)
    return img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.Resampling.LANCZOS)


def _record_isbn(
    raw_value: str,
    source: Literal["barcode", "ocr"],
    seen: set[str],
    results: list[dict[str, str]],
) -> None:
    norm = normalize_isbn(raw_value)
    if not norm or not is_valid_isbn(norm):
        return

    # Code-barres EAN-13 : accepte tous les codes valides par checksum (978/979 + locaux ex: 201... / 611...).
    # OCR brut : filtre sur les préfixes livre connus (978, 979, 2xx, 611) ou ISBN-10.
    if source == "ocr" and len(norm) == 13 and not norm.startswith(("978", "979", "2", "611")):
        return

    isbn_13 = to_isbn13(norm)
    if not isbn_13 or isbn_13 in seen:
        return

    seen.add(isbn_13)
    results.append({
        "isbn_13": isbn_13,
        "raw": raw_value.strip(),
        "source": source,
    })


def _read_barcodes_compat(view: Image.Image):
    try:
        return zxingcpp.read_barcodes(
            view,
            try_rotate=True,
            try_downscale=True,
            try_invert=True,
        )
    except TypeError:
        return zxingcpp.read_barcodes(view)


def _scan_barcodes_on_view(
    view: Image.Image,
    seen: set[str],
    results: list[dict[str, str]],
) -> None:
    for barcode in _read_barcodes_compat(view):
        if barcode.text:
            _record_isbn(barcode.text, "barcode", seen, results)


def _iter_tiles(img: Image.Image) -> list[Image.Image]:
    """Découpe en grille 2x2 avec recouvrement pour détecter plusieurs petits codes-barres."""
    w, h = img.size
    if min(w, h) < 400:
        return []
    mw, mh = int(w * 0.58), int(h * 0.58)
    return [
        img.crop((0, 0, mw, mh)),
        img.crop((w - mw, 0, w, mh)),
        img.crop((0, h - mh, mw, h)),
        img.crop((w - mw, h - mh, w, h)),
    ]


def _extract_isbn_from_text(
    text: str,
    seen: set[str],
    results: list[dict[str, str]],
) -> None:
    for match in _ISBN_LINE_RE.finditer(text):
        _record_isbn(match.group(1), "ocr", seen, results)
    for match in _ISBN_CANDIDATE_RE.finditer(text):
        _record_isbn(match.group(0), "ocr", seen, results)


def _clean_ocr_lines(text: str) -> list[str]:
    lines: list[str] = []
    seen_lines: set[str] = set()
    for raw in text.splitlines():
        line = _CLEAN_LINE_RE.sub(" ", raw).strip(" |_-–—:;,.")
        if len(line) < 4:
            continue
        if sum(1 for ch in line if ch.isalpha()) < 3:
            continue
        key = line.lower()
        if key in seen_lines:
            continue
        seen_lines.add(key)
        lines.append(line)
    return lines


def _ocr_text(view: Image.Image, psm: int) -> str:
    try:
        return pytesseract.image_to_string(view, lang="fra+eng", config=f"--oem 3 --psm {psm}")
    except pytesseract.TesseractError:
        return pytesseract.image_to_string(view, config=f"--oem 3 --psm {psm}")


def extract_isbns_from_bytes(image_bytes: bytes) -> dict[str, Any]:
    """
    Extraction multi-ISBN rapide et 100 % locale (sans IA) :
      1. Passe rapide zxing-cpp sur l'image niveaux de gris + tuiles 2x2 → sortie immédiate (< 0.5 s).
      2. Si 0 code trouvé : variantes contraste/netteté + rotations 90°/270° → sortie immédiate si trouvé.
      3. Repli OCR Tesseract uniquement si aucun code-barres n'a été détecté.
    """
    with Image.open(io.BytesIO(image_bytes)) as opened:
        rgb = ImageOps.exif_transpose(opened).convert("RGB")

    rgb = _resize_if_needed(rgb)
    gray = ImageOps.autocontrast(rgb.convert("L"))

    seen: set[str] = set()
    results: list[dict[str, str]] = []

    # Passe 1 : lecture immédiate sur image complète + grille 2x2 (rapide, couvre single & bulk)
    _scan_barcodes_on_view(gray, seen, results)
    for tile in _iter_tiles(gray):
        _scan_barcodes_on_view(tile, seen, results)

    if results:
        return {"count": len(results), "isbns": results, "ocr_text": "", "ocr_lines": []}

    # Passe 2 : variantes de contraste et rotations si rien n'a été lu
    sharp = gray.filter(ImageFilter.SHARPEN)
    high_contrast = gray.point(lambda p: 255 if p > 140 else 0)
    for view in (sharp, high_contrast, rgb, gray.rotate(90, expand=True), gray.rotate(270, expand=True)):
        _scan_barcodes_on_view(view, seen, results)
        if results:
            return {"count": len(results), "isbns": results, "ocr_text": "", "ocr_lines": []}

    # Passe 3 : OCR Tesseract uniquement en dernier recours (évite les 15-20 s inutiles)
    best_text = ""
    best_score = -1
    for angle in (0, 90, 270):
        rotated = gray if angle == 0 else gray.rotate(angle, expand=True)
        text = _ocr_text(rotated, psm=11)
        _extract_isbn_from_text(text, seen, results)
        lines = _clean_ocr_lines(text)
        score = sum(len(l) for l in lines)
        if score > best_score:
            best_score = score
            best_text = text
        if results:
            break

    return {
        "count": len(results),
        "isbns": results,
        "ocr_text": best_text.strip()[:1500],
        "ocr_lines": _clean_ocr_lines(best_text)[:12],
    }
