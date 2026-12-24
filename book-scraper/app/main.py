import asyncio
import hmac
import os
from typing import Optional

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile, status

from .aggregator import DEFAULT_SOURCES, run_covers_search, run_lookup
from .classifier import classify_book_with_gemini
from .isbn_scanner import extract_isbns_from_bytes
from .schemas import (
    ClassifyRequest,
    ClassifyResponse,
    CoversRequest,
    CoversResponse,
    ExtractIsbnResponse,
    LookupRequest,
    LookupResponse,
)

app = FastAPI(title="Livrezone Book Scraper Service", version="1.0.0")


def verify_internal_token(x_scraper_token: Optional[str] = Header(default=None)) -> None:
    expected = (os.getenv("SCRAPER_INTERNAL_TOKEN") or "").strip()
    if not expected:
        return
    if not x_scraper_token or not hmac.compare_digest(x_scraper_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Scraper-Token",
        )


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/sources", dependencies=[Depends(verify_internal_token)])
async def list_sources() -> dict:
    return {"default_sources": [s.model_dump() for s in DEFAULT_SOURCES]}


@app.post("/lookup", response_model=LookupResponse, dependencies=[Depends(verify_internal_token)])
async def lookup_book(req: LookupRequest) -> LookupResponse:
    if not (req.isbn or req.title):
        raise HTTPException(status_code=422, detail="Provide at least isbn or title")
    return await run_lookup(req)


@app.post("/covers", response_model=CoversResponse, dependencies=[Depends(verify_internal_token)])
async def search_covers(req: CoversRequest) -> CoversResponse:
    if not (req.isbn or req.title):
        raise HTTPException(status_code=422, detail="Provide at least isbn or title")
    return await run_covers_search(req)


@app.post("/classify", response_model=ClassifyResponse, dependencies=[Depends(verify_internal_token)])
async def classify_book(req: ClassifyRequest) -> ClassifyResponse:
    try:
        return await asyncio.to_thread(classify_book_with_gemini, req)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Erreur Gemini : {exc}") from exc


@app.post("/extract-isbn", response_model=ExtractIsbnResponse, dependencies=[Depends(verify_internal_token)])
async def extract_isbn(image: UploadFile = File(...)) -> ExtractIsbnResponse:
    data = await image.read()
    if not data:
        raise HTTPException(status_code=422, detail="Image vide")
    if len(data) > 12 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image trop volumineuse (max 12 Mo)")

    try:
        result = await asyncio.to_thread(extract_isbns_from_bytes, data)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Impossible de lire l'image : {exc}") from exc

    return ExtractIsbnResponse(
        count=int(result["count"]),
        isbns=result["isbns"],
        ocr_text=str(result.get("ocr_text") or ""),
        ocr_lines=list(result.get("ocr_lines") or []),
    )
