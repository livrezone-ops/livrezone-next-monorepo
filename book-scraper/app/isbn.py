import re
from typing import Optional


def normalize_isbn(value: object) -> Optional[str]:
    """Strip non-ISBN chars and return a 10- or 13-char uppercase string, or None."""
    if value is None:
        return None
    cleaned = re.sub(r"[^0-9Xx]", "", str(value)).upper()
    if len(cleaned) not in (10, 13):
        return None
    return cleaned


def is_valid_isbn10(isbn: str) -> bool:
    if not re.fullmatch(r"\d{9}[\dX]", isbn):
        return False
    total = sum((10 if ch == "X" else int(ch)) * (10 - idx) for idx, ch in enumerate(isbn))
    return total % 11 == 0


def is_valid_isbn13(isbn: str) -> bool:
    if not re.fullmatch(r"\d{13}", isbn):
        return False
    total = sum(int(ch) * (1 if idx % 2 == 0 else 3) for idx, ch in enumerate(isbn[:12]))
    expected = (10 - total % 10) % 10
    return expected == int(isbn[-1])


def is_valid_isbn(isbn: str) -> bool:
    if len(isbn) == 10:
        return is_valid_isbn10(isbn)
    if len(isbn) == 13:
        return is_valid_isbn13(isbn)
    return False


def isbn13_to_isbn10(isbn13: str) -> Optional[str]:
    if len(isbn13) != 13 or not isbn13.startswith("978") or not isbn13.isdigit():
        return None
    base = isbn13[3:12]
    total = sum((10 - idx) * int(ch) for idx, ch in enumerate(base))
    check_val = (11 - total % 11) % 11
    check_char = "X" if check_val == 10 else str(check_val)
    return base + check_char


def isbn10_to_isbn13(isbn10: str) -> Optional[str]:
    if len(isbn10) != 10 or not re.fullmatch(r"\d{9}[\dX]", isbn10):
        return None
    base = "978" + isbn10[:9]
    total = sum(int(ch) * (1 if idx % 2 == 0 else 3) for idx, ch in enumerate(base))
    check_digit = (10 - total % 10) % 10
    return base + str(check_digit)


def to_isbn13(isbn: Optional[str]) -> Optional[str]:
    norm = normalize_isbn(isbn)
    if not norm:
        return None
    if len(norm) == 13:
        return norm
    return isbn10_to_isbn13(norm)


def equivalent_isbns(isbn: str) -> set[str]:
    norm = normalize_isbn(isbn)
    if not norm:
        return set()
    eq = {norm}
    if len(norm) == 13:
        i10 = isbn13_to_isbn10(norm)
        if i10:
            eq.add(i10)
    elif len(norm) == 10:
        i13 = isbn10_to_isbn13(norm)
        if i13:
            eq.add(i13)
    return eq
