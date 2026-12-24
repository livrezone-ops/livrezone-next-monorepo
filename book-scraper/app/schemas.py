from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


SourceKind = Literal["native", "builtin", "custom_json", "custom_html"]
ProviderStatusKind = Literal[
    "ok",
    "not_found",
    "rate_limited",
    "blocked_antibot",
    "error",
    "disabled",
]


class SourceEntry(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    name: str = Field(default="", max_length=120)
    enabled: bool = True
    priority: int = 100
    type: SourceKind = "native"
    url_template: Optional[str] = None
    api_key: Optional[str] = None
    headers: dict[str, str] = Field(default_factory=dict)
    selectors: dict[str, str] = Field(default_factory=dict)


class TokensConfig(BaseModel):
    google_books_api_key: Optional[str] = None
    gemini_api_key: Optional[str] = None
    gemini_model: str = "gemini-2.5-flash"


class LookupRequest(BaseModel):
    isbn: Optional[str] = None
    title: Optional[str] = None
    author: Optional[str] = None
    sources: list[SourceEntry] = Field(default_factory=list)
    tokens: TokensConfig = Field(default_factory=TokensConfig)
    timeout_seconds: int = Field(default=15, ge=3, le=45)
    probe_covers: bool = True


class CoversRequest(BaseModel):
    isbn: Optional[str] = None
    title: Optional[str] = None
    author: Optional[str] = None
    sources: list[SourceEntry] = Field(default_factory=list)
    tokens: TokensConfig = Field(default_factory=TokensConfig)
    timeout_seconds: int = Field(default=15, ge=3, le=45)


class CoverCandidate(BaseModel):
    url: str
    source: str
    label: str = ""
    width: Optional[int] = None
    height: Optional[int] = None
    size_bytes: Optional[int] = None
    mime_type: Optional[str] = None
    quality_score: int = 0


class SourceStatus(BaseModel):
    source: str
    name: str
    status: ProviderStatusKind
    message: str = ""
    duration_ms: int = 0


class BookMetadata(BaseModel):
    isbn_13: Optional[str] = None
    isbn_10: Optional[str] = None
    title: Optional[str] = None
    subtitle: Optional[str] = None
    authors: list[str] = Field(default_factory=list)
    publisher: Optional[str] = None
    publication_date: Optional[str] = None
    description: Optional[str] = None
    page_count: Optional[int] = None
    language_code: Optional[str] = None
    categories: list[str] = Field(default_factory=list)
    indicative_price: Optional[float] = None
    indicative_price_currency: Optional[str] = None
    metadata_source: Optional[str] = None
    metadata_sources: list[str] = Field(default_factory=list)


class LookupResponse(BaseModel):
    found: bool
    metadata: BookMetadata
    covers: list[CoverCandidate] = Field(default_factory=list)
    sources_status: list[SourceStatus] = Field(default_factory=list)


class CoversResponse(BaseModel):
    covers: list[CoverCandidate] = Field(default_factory=list)
    sources_status: list[SourceStatus] = Field(default_factory=list)


class TaxonomyCategory(BaseModel):
    parent: str
    children: list[str] = Field(default_factory=list)


class TaxonomyOptions(BaseModel):
    categories: list[TaxonomyCategory] = Field(default_factory=list)
    levels: list[str] = Field(default_factory=list)
    subjects: list[str] = Field(default_factory=list)


class ClassifyRequest(BaseModel):
    isbn_13: Optional[str] = None
    title: str = Field(..., min_length=1)
    authors: list[str] = Field(default_factory=list)
    publisher: Optional[str] = None
    language: Optional[str] = None
    description: Optional[str] = None
    taxonomy: Optional[TaxonomyOptions] = None
    tokens: TokensConfig = Field(default_factory=TokensConfig)


class ClassifyResponse(BaseModel):
    category_parent: str
    category_child: str
    subject: str
    level: str
    model_used: str
    raw: Optional[dict[str, Any]] = None


class ExtractedIsbn(BaseModel):
    isbn_13: str
    raw: str
    source: Literal["barcode", "ocr"]


class ExtractIsbnResponse(BaseModel):
    count: int
    isbns: list[ExtractedIsbn] = Field(default_factory=list)
    ocr_text: str = ""
    ocr_lines: list[str] = Field(default_factory=list)
