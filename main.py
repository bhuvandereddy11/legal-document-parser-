"""
Legal Document Automation Platform
Inspired by LexisNexis Protégé — powered entirely by Groq API
"""

import os
import json
import time
import uuid
import logging
import asyncio
from datetime import datetime
from typing import Optional

import tiktoken
import pdfplumber
from io import BytesIO

from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings
from groq import Groq, APIStatusError, APIConnectionError, RateLimitError
from tenacity import (
    retry,
    stop_after_attempt,
    wait_exponential,
    retry_if_exception_type,
    before_sleep_log,
)
from dotenv import load_dotenv

load_dotenv()

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

class Settings(BaseSettings):
    groq_api_key: str = Field(..., env="GROQ_API_KEY")
    primary_model: str = "llama-3.3-70b-versatile"
    fallback_model: str = "llama-3.1-8b-instant"
    max_upload_bytes: int = 10 * 1024 * 1024  # 10 MB
    chunk_tokens: int = 500
    chunk_overlap_tokens: int = 50
    max_chunks_for_analysis: int = 8  # keep prompt within context window

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger("legal-platform")

# ---------------------------------------------------------------------------
# In-memory document store
# ---------------------------------------------------------------------------

# Structure per entry:
# {
#   "doc_id": str,
#   "filename": str,
#   "upload_time": str (ISO),
#   "file_size_bytes": int,
#   "page_count": int,
#   "chunks": [{"chunk_id": int, "page": int, "text": str}],
#   "full_text": str,
#   "classification": dict | None,
#   "key_terms": dict | None,
#   "risk_analysis": dict | None,
#   "status": "uploaded" | "processing" | "complete" | "error",
#   "error": str | None,
# }

document_store: dict[str, dict] = {}

# ---------------------------------------------------------------------------
# Groq client + retry wrapper
# ---------------------------------------------------------------------------

groq_client = Groq(api_key=settings.groq_api_key)

RETRYABLE = (RateLimitError, APIConnectionError)

@retry(
    retry=retry_if_exception_type(RETRYABLE),
    wait=wait_exponential(multiplier=1, min=2, max=30),
    stop=stop_after_attempt(4),
    before_sleep=before_sleep_log(logger, logging.WARNING),
    reraise=True,
)
def _chat_completion(messages: list[dict], model: str | None = None, response_format: dict | None = None) -> str:
    """Send a chat request to Groq with automatic retry and model fallback."""
    chosen_model = model or settings.primary_model
    kwargs = dict(
        model=chosen_model,
        messages=messages,
        temperature=0.1,
        max_tokens=2048,
    )
    if response_format:
        kwargs["response_format"] = response_format

    try:
        response = groq_client.chat.completions.create(**kwargs)
        return response.choices[0].message.content.strip()
    except APIStatusError as exc:
        if exc.status_code in (429, 503) and chosen_model != settings.fallback_model:
            logger.warning("Primary model unavailable (%s), falling back to %s", exc.status_code, settings.fallback_model)
            kwargs["model"] = settings.fallback_model
            response = groq_client.chat.completions.create(**kwargs)
            return response.choices[0].message.content.strip()
        raise


async def chat_async(messages: list[dict], model: str | None = None, response_format: dict | None = None) -> str:
    """Async wrapper — runs blocking Groq call in thread pool."""
    return await asyncio.get_event_loop().run_in_executor(
        None, lambda: _chat_completion(messages, model, response_format)
    )

# ---------------------------------------------------------------------------
# Text extraction & chunking
# ---------------------------------------------------------------------------

def extract_text_from_pdf(file_bytes: bytes) -> tuple[str, int]:
    """Return (full_text, page_count) from raw PDF bytes."""
    with pdfplumber.open(BytesIO(file_bytes)) as pdf:
        pages = []
        for page in pdf.pages:
            text = page.extract_text() or ""
            pages.append(text.strip())
        return "\n\n".join(pages), len(pdf.pages)


def count_tokens(text: str) -> int:
    enc = tiktoken.get_encoding("cl100k_base")
    return len(enc.encode(text))


def chunk_text(full_text: str, chunk_tokens: int = 500, overlap_tokens: int = 50) -> list[dict]:
    """Split text into overlapping token-aware chunks with page-number estimation."""
    enc = tiktoken.get_encoding("cl100k_base")
    tokens = enc.encode(full_text)
    total = len(tokens)

    chunks = []
    start = 0
    chunk_id = 0

    while start < total:
        end = min(start + chunk_tokens, total)
        chunk_token_ids = tokens[start:end]
        chunk_text_str = enc.decode(chunk_token_ids)

        # Rough page estimation (assume ~250 tokens/page)
        estimated_page = max(1, start // 250 + 1)

        chunks.append({
            "chunk_id": chunk_id,
            "page": estimated_page,
            "text": chunk_text_str,
            "token_count": len(chunk_token_ids),
        })

        chunk_id += 1
        start += chunk_tokens - overlap_tokens  # slide with overlap

    return chunks


def build_context(chunks: list[dict], max_chunks: int = 8) -> str:
    """Select representative chunks and join as analysis context."""
    selected = chunks[:max_chunks]
    return "\n\n---\n\n".join(c["text"] for c in selected)

# ---------------------------------------------------------------------------
# Groq-powered analysis functions
# ---------------------------------------------------------------------------

async def classify_document(context: str) -> dict:
    """Classify the legal document type with confidence score."""
    system_prompt = (
        "You are an expert legal analyst specializing in document classification. "
        "Your task is to analyze legal documents and classify them accurately."
    )
    user_prompt = f"""Analyze the following legal document excerpt and classify it.

DOCUMENT:
{context}

Respond with ONLY valid JSON in this exact format:
{{
  "type": "<one of: Contract, NDA, Legal Brief, Court Filing, Compliance Doc, Other>",
  "confidence": <float between 0.0 and 1.0>,
  "reasoning": "<2-3 sentence explanation of why you chose this classification>",
  "subtype": "<optional: more specific classification like 'Employment Contract' or 'Software License'>",
  "jurisdiction_hint": "<any jurisdiction or governing law you can infer, or null>"
}}"""

    raw = await chat_async(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
    )
    return _parse_json_response(raw, "classification")


async def extract_key_terms(context: str) -> dict:
    """Extract structured key legal terms from document."""
    system_prompt = (
        "You are a meticulous legal paralegal. Extract key legal terms, entities, "
        "and obligations from legal documents in structured JSON format."
    )
    user_prompt = f"""Extract all key legal terms from the document below.

DOCUMENT:
{context}

Respond with ONLY valid JSON in this exact format:
{{
  "parties": [
    {{"name": "<party name>", "role": "<role e.g. Licensor, Employer, Plaintiff>", "type": "<Individual|Corporation|LLC|Government|Other>"}}
  ],
  "dates": [
    {{"label": "<what the date refers to>", "date": "<date string as found in doc>", "significance": "<why this date matters>"}}
  ],
  "obligations": [
    {{"party": "<who has the obligation>", "obligation": "<what they must do>", "condition": "<any triggering condition or null>"}}
  ],
  "payment_terms": [
    {{"amount": "<amount or null>", "currency": "<currency or null>", "schedule": "<payment schedule>", "condition": "<payment condition>"}}
  ],
  "liability_clauses": [
    {{"clause_summary": "<brief summary>", "capped": <true|false>, "cap_amount": "<amount or null>"}}
  ],
  "termination_conditions": ["<condition 1>", "<condition 2>"],
  "governing_law": "<jurisdiction or null>",
  "effective_date": "<effective date or null>",
  "expiration_date": "<expiration date or null>"
}}"""

    raw = await chat_async(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
    )
    return _parse_json_response(raw, "key_terms")


async def analyze_risks(context: str) -> dict:
    """Identify and rate risk clauses in the document."""
    system_prompt = (
        "You are a senior legal risk analyst. Your job is to identify clauses that create "
        "significant legal, financial, or operational risk for the signing parties. "
        "Be thorough, precise, and use established legal risk frameworks."
    )
    user_prompt = f"""Perform a comprehensive risk analysis on this legal document.

DOCUMENT:
{context}

Flag all high-risk clauses. Risk levels: CRITICAL (immediate action required), HIGH (significant concern), MEDIUM (worth negotiating), LOW (minor concern).

High-risk clause types to look for (not exhaustive):
- Unlimited liability or uncapped indemnification
- Broad IP assignment (including future inventions)
- Restrictive non-compete or non-solicitation
- Unilateral amendment rights
- Automatic renewal without notice
- Broad confidentiality with no carve-outs
- Liquidated damages
- Waiver of jury trial
- Mandatory arbitration (especially with limitations)
- Personal guarantee clauses
- Force majeure exclusions that are too narrow

Respond with ONLY valid JSON:
{{
  "overall_risk_level": "<CRITICAL|HIGH|MEDIUM|LOW>",
  "risk_summary": "<2-3 sentence executive summary of the document's risk profile>",
  "flagged_clauses": [
    {{
      "clause_type": "<type of clause>",
      "risk_level": "<CRITICAL|HIGH|MEDIUM|LOW>",
      "excerpt": "<brief quote or description of the offending language>",
      "explanation": "<why this is risky and for which party>",
      "recommended_action": "<what to do: negotiate, remove, clarify, or accept>"
    }}
  ],
  "missing_protections": [
    "<protection that is absent but should be present>"
  ],
  "favorable_clauses": [
    "<clauses that are fair or favorable>"
  ]
}}"""

    raw = await chat_async(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
    )
    return _parse_json_response(raw, "risk_analysis")


def _parse_json_response(raw: str, label: str) -> dict:
    """Safely parse JSON from Groq response, stripping markdown fences if present."""
    text = raw.strip()
    # Strip ```json ... ``` or ``` ... ``` markdown fences
    if text.startswith("```"):
        lines = text.splitlines()
        text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        logger.error("Failed to parse %s JSON: %s\nRaw: %s", label, exc, raw[:500])
        return {"error": f"JSON parse error in {label}", "raw_response": raw[:1000]}

# ---------------------------------------------------------------------------
# Background full analysis pipeline
# ---------------------------------------------------------------------------

async def run_full_analysis(doc_id: str) -> None:
    """Run classify → extract → risk in parallel then cache results."""
    doc = document_store.get(doc_id)
    if not doc:
        return

    document_store[doc_id]["status"] = "processing"
    context = build_context(doc["chunks"], max_chunks=settings.max_chunks_for_analysis)

    try:
        classification, key_terms, risk_analysis = await asyncio.gather(
            classify_document(context),
            extract_key_terms(context),
            analyze_risks(context),
        )
        document_store[doc_id].update({
            "classification": classification,
            "key_terms": key_terms,
            "risk_analysis": risk_analysis,
            "status": "complete",
            "analyzed_at": datetime.utcnow().isoformat() + "Z",
        })
        logger.info("Full analysis complete for doc_id=%s", doc_id)
    except Exception as exc:
        logger.exception("Analysis failed for doc_id=%s", doc_id)
        document_store[doc_id].update({
            "status": "error",
            "error": str(exc),
        })

# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------

app = FastAPI(
    title="LexisNexis Protégé Demo",
    description="""
## Groq-Powered Legal Document Automation

Upload any legal PDF → AI instantly **classifies**, **extracts key terms**, and **flags risk clauses**.

### Workflow
1. `POST /documents/upload` — upload PDF, get immediate classification
2. Poll `GET /documents/{doc_id}` until `status == "complete"`
3. Inspect `classification`, `key_terms`, `risk_analysis` in the response
4. `POST /documents/{doc_id}/query` — ask free-form legal questions (RAG)

### Models
- **Primary**: `llama-3.1-70b-versatile` (Groq)
- **Fallback**: `mixtral-8x7b-32768` (auto-switched on rate limit)

### Analysis pipeline (runs in parallel via `asyncio.gather`)
| Step | Groq call | Output |
|------|-----------|--------|
| Classification | 1 | type, confidence, reasoning |
| Key terms extraction | 2 | parties, dates, obligations, payment, liability |
| Risk analysis | 3 | flagged clauses with CRITICAL/HIGH/MEDIUM/LOW ratings |
""",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    contact={
        "name": "LexisNexis Protégé Demo",
        "url": "https://github.com/your-repo/legal-doc-platform",
    },
    license_info={"name": "MIT"},
    openapi_tags=[
        {
            "name": "System",
            "description": "Health check and server status.",
        },
        {
            "name": "Documents",
            "description": "Upload, retrieve, analyze, query, and delete legal documents.",
        },
        {
            "name": "Batch",
            "description": "Upload and process multiple documents simultaneously.",
        },
    ],
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Pydantic response models
# ---------------------------------------------------------------------------

class DocumentSummary(BaseModel):
    doc_id: str
    filename: str
    upload_time: str
    file_size_bytes: int
    page_count: int
    chunk_count: int
    status: str
    classification_type: Optional[str] = None
    overall_risk_level: Optional[str] = None

class HealthResponse(BaseModel):
    status: str
    timestamp: str
    groq_model: str
    documents_in_store: int
    version: str

# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/health", response_model=HealthResponse, tags=["System"])
async def health_check():
    """Liveness + readiness check. Validates Groq connectivity."""
    # Quick Groq ping
    groq_ok = True
    try:
        await chat_async(
            messages=[{"role": "user", "content": "Reply with just: OK"}],
            model=settings.primary_model,
        )
    except Exception:
        groq_ok = False

    return HealthResponse(
        status="healthy" if groq_ok else "degraded",
        timestamp=datetime.utcnow().isoformat() + "Z",
        groq_model=settings.primary_model,
        documents_in_store=len(document_store),
        version="1.0.0",
    )


@app.post("/documents/upload", tags=["Documents"], status_code=202)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(..., description="PDF file (max 10 MB)"),
    auto_analyze: bool = True,
):
    """
    Upload a PDF document.
    - Extracts text and chunks it
    - Classifies the document (always)
    - Optionally runs full analysis pipeline in background (auto_analyze=true)

    Returns doc_id for subsequent queries.
    """
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    file_bytes = await file.read()
    if len(file_bytes) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Max size: {settings.max_upload_bytes // (1024*1024)} MB",
        )

    doc_id = str(uuid.uuid4())
    logger.info("Received upload: filename=%s doc_id=%s size=%d", file.filename, doc_id, len(file_bytes))

    # Extract text
    try:
        full_text, page_count = extract_text_from_pdf(file_bytes)
    except Exception as exc:
        logger.exception("PDF extraction failed")
        raise HTTPException(status_code=422, detail=f"Could not parse PDF: {exc}")

    if not full_text.strip():
        raise HTTPException(status_code=422, detail="PDF appears to be empty or image-only (no extractable text).")

    chunks = chunk_text(full_text, chunk_tokens=settings.chunk_tokens, overlap_tokens=settings.chunk_overlap_tokens)

    document_store[doc_id] = {
        "doc_id": doc_id,
        "filename": file.filename,
        "upload_time": datetime.utcnow().isoformat() + "Z",
        "file_size_bytes": len(file_bytes),
        "page_count": page_count,
        "total_tokens": count_tokens(full_text),
        "chunks": chunks,
        "full_text": full_text,
        "classification": None,
        "key_terms": None,
        "risk_analysis": None,
        "status": "uploaded",
        "error": None,
    }

    # Run quick classification inline (fast, single call)
    context = build_context(chunks, max_chunks=4)
    try:
        classification = await classify_document(context)
        document_store[doc_id]["classification"] = classification
        document_store[doc_id]["status"] = "classified"
    except Exception as exc:
        logger.warning("Classification failed for %s: %s", doc_id, exc)

    # Schedule full analysis in background if requested
    if auto_analyze:
        background_tasks.add_task(run_full_analysis, doc_id)
        document_store[doc_id]["status"] = "processing"

    doc = document_store[doc_id]
    return {
        "doc_id": doc_id,
        "filename": file.filename,
        "status": doc["status"],
        "page_count": page_count,
        "chunk_count": len(chunks),
        "total_tokens": doc["total_tokens"],
        "classification": doc["classification"],
        "message": "Document uploaded. Full analysis running in background." if auto_analyze else "Document uploaded and classified.",
        "links": {
            "self": f"/documents/{doc_id}",
            "analyze": f"/documents/{doc_id}/analyze",
        },
    }


@app.get("/documents", tags=["Documents"])
async def list_documents():
    """List all documents in the store with summary info."""
    summaries = []
    for doc in document_store.values():
        summaries.append({
            "doc_id": doc["doc_id"],
            "filename": doc["filename"],
            "upload_time": doc["upload_time"],
            "file_size_bytes": doc["file_size_bytes"],
            "page_count": doc["page_count"],
            "chunk_count": len(doc["chunks"]),
            "total_tokens": doc.get("total_tokens"),
            "status": doc["status"],
            "classification_type": (doc["classification"] or {}).get("type"),
            "overall_risk_level": (doc["risk_analysis"] or {}).get("overall_risk_level"),
        })
    return {"count": len(summaries), "documents": summaries}


@app.get("/documents/{doc_id}", tags=["Documents"])
async def get_document(doc_id: str, include_text: bool = False):
    """
    Retrieve full analysis results for a document.
    - Pass include_text=true to also return the extracted full text and chunks.
    """
    doc = document_store.get(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Document {doc_id} not found.")

    response = {
        "doc_id": doc["doc_id"],
        "filename": doc["filename"],
        "upload_time": doc["upload_time"],
        "file_size_bytes": doc["file_size_bytes"],
        "page_count": doc["page_count"],
        "chunk_count": len(doc["chunks"]),
        "total_tokens": doc.get("total_tokens"),
        "status": doc["status"],
        "error": doc.get("error"),
        "classification": doc["classification"],
        "key_terms": doc["key_terms"],
        "risk_analysis": doc["risk_analysis"],
        "analyzed_at": doc.get("analyzed_at"),
    }

    if include_text:
        response["full_text"] = doc["full_text"]
        response["chunks"] = doc["chunks"]

    return response


@app.post("/documents/{doc_id}/analyze", tags=["Documents"])
async def analyze_document(doc_id: str, background_tasks: BackgroundTasks, force: bool = False):
    """
    Trigger the full analysis pipeline (classify + extract + risk analysis).
    - If analysis already exists and force=false, returns cached results.
    - Use force=true to re-run analysis even if results exist.
    """
    doc = document_store.get(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Document {doc_id} not found.")

    if doc["status"] == "processing":
        return {"doc_id": doc_id, "status": "processing", "message": "Analysis already in progress."}

    already_complete = doc["status"] == "complete" and doc["classification"] and doc["key_terms"] and doc["risk_analysis"]
    if already_complete and not force:
        return {
            "doc_id": doc_id,
            "status": "complete",
            "message": "Analysis already complete. Use force=true to re-run.",
            "classification": doc["classification"],
            "key_terms": doc["key_terms"],
            "risk_analysis": doc["risk_analysis"],
        }

    background_tasks.add_task(run_full_analysis, doc_id)
    document_store[doc_id]["status"] = "processing"

    return {
        "doc_id": doc_id,
        "status": "processing",
        "message": "Full analysis pipeline started. Poll GET /documents/{doc_id} for results.",
    }


@app.post("/documents/batch/upload", tags=["Batch"], status_code=202)
async def batch_upload(
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
):
    """
    Upload multiple PDF documents at once (max 10 files).
    Each document is classified immediately; full analysis runs in background.
    """
    if len(files) > 10:
        raise HTTPException(status_code=400, detail="Maximum 10 files per batch.")

    results = []
    for file in files:
        try:
            file_bytes = await file.read()
            if len(file_bytes) > settings.max_upload_bytes:
                results.append({"filename": file.filename, "error": "File too large"})
                continue

            doc_id = str(uuid.uuid4())
            full_text, page_count = extract_text_from_pdf(file_bytes)
            chunks = chunk_text(full_text)

            document_store[doc_id] = {
                "doc_id": doc_id,
                "filename": file.filename,
                "upload_time": datetime.utcnow().isoformat() + "Z",
                "file_size_bytes": len(file_bytes),
                "page_count": page_count,
                "total_tokens": count_tokens(full_text),
                "chunks": chunks,
                "full_text": full_text,
                "classification": None,
                "key_terms": None,
                "risk_analysis": None,
                "status": "processing",
                "error": None,
            }
            background_tasks.add_task(run_full_analysis, doc_id)
            results.append({"filename": file.filename, "doc_id": doc_id, "status": "processing"})
        except Exception as exc:
            results.append({"filename": file.filename, "error": str(exc)})

    return {"batch_count": len(files), "results": results}


@app.delete("/documents/{doc_id}", tags=["Documents"])
async def delete_document(doc_id: str):
    """Remove a document and all its analysis results from the store."""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail=f"Document {doc_id} not found.")
    del document_store[doc_id]
    logger.info("Deleted doc_id=%s", doc_id)
    return {"doc_id": doc_id, "deleted": True}


@app.post("/documents/{doc_id}/query", tags=["Documents"])
async def query_document(doc_id: str, question: str):
    """
    Ask a free-form legal question about a specific document.
    Uses the document's extracted chunks as RAG context.
    """
    doc = document_store.get(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Document {doc_id} not found.")

    context = build_context(doc["chunks"], max_chunks=settings.max_chunks_for_analysis)

    system_prompt = (
        "You are a legal assistant answering questions about a specific document. "
        "Base your answer ONLY on the document content provided. "
        "If the document does not contain enough information to answer, say so clearly. "
        "Cite relevant sections when possible."
    )
    user_prompt = f"""DOCUMENT CONTEXT:
{context}

QUESTION: {question}

Provide a clear, precise legal answer based solely on the document above."""

    try:
        answer = await chat_async(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ]
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Groq API error: {exc}")

    return {
        "doc_id": doc_id,
        "question": question,
        "answer": answer,
        "context_chunks_used": min(settings.max_chunks_for_analysis, len(doc["chunks"])),
    }


# ---------------------------------------------------------------------------
# Error handlers
# ---------------------------------------------------------------------------

@app.exception_handler(RateLimitError)
async def groq_rate_limit_handler(request, exc):
    return JSONResponse(
        status_code=429,
        content={"error": "Groq API rate limit exceeded. Please retry in a few seconds.", "detail": str(exc)},
    )

@app.exception_handler(APIConnectionError)
async def groq_connection_handler(request, exc):
    return JSONResponse(
        status_code=502,
        content={"error": "Could not connect to Groq API. Check your network and API key.", "detail": str(exc)},
    )


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
