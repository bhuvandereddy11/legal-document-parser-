"""
LexisNexis Protégé Demo — FastAPI backend
Powered entirely by Groq (llama-3.3-70b-versatile)
"""

import asyncio
import json
import logging
import uuid
from datetime import datetime
from io import BytesIO
from typing import Optional

import pdfplumber
import tiktoken
from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from groq import APIConnectionError, APIStatusError, Groq, RateLimitError
from pydantic import BaseModel
from tenacity import (
    before_sleep_log,
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from config import get_settings

# ── Logging ───────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger("protege")

# ── Settings + Groq client ────────────────────────────────────────────────────

cfg = get_settings()
groq_client = Groq(api_key=cfg.groq_api_key)

# ── In-memory document store ──────────────────────────────────────────────────
# doc_id → full document dict (swap for Redis/Postgres in production)

store: dict[str, dict] = {}

# ── FastAPI app ───────────────────────────────────────────────────────────────

app = FastAPI(
    title="LexisNexis Protégé Demo",
    description="""
## Groq-Powered Legal Document Automation

Upload a legal PDF → the AI **classifies** it, **extracts key terms**, and
**flags risk clauses** — all in ~3 seconds via parallel Groq inference.

### Workflow
1. `POST /documents/upload` — upload PDF, get instant classification
2. Poll `GET /documents/{id}` until `status == "complete"`
3. `POST /documents/{id}/query` — ask free-form legal questions (RAG)

### Models
| Role | Model |
|------|-------|
| Primary | `llama-3.3-70b-versatile` |
| Fallback | `llama-3.1-8b-instant` |
""",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_tags=[
        {"name": "System", "description": "Health and readiness."},
        {"name": "Documents", "description": "Upload, retrieve, analyze, query, delete."},
        {"name": "Batch", "description": "Multi-document upload."},
    ],
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cfg.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────────────────────────────────────
# PDF extraction & chunking
# ─────────────────────────────────────────────────────────────────────────────

def extract_text(file_bytes: bytes) -> tuple[str, int]:
    """Return (full_text, page_count) from raw PDF bytes."""
    with pdfplumber.open(BytesIO(file_bytes)) as pdf:
        pages = [p.extract_text() or "" for p in pdf.pages]
        return "\n\n".join(p.strip() for p in pages), len(pdf.pages)


def count_tokens(text: str) -> int:
    enc = tiktoken.get_encoding("cl100k_base")
    return len(enc.encode(text))


def chunk_text(text: str) -> list[dict]:
    """Token-aware 500-token chunks with 50-token overlap."""
    enc = tiktoken.get_encoding("cl100k_base")
    tokens = enc.encode(text)
    chunks, idx = [], 0

    while idx < len(tokens):
        end = min(idx + cfg.chunk_tokens, len(tokens))
        chunk_str = enc.decode(tokens[idx:end])
        chunks.append({
            "chunk_id": len(chunks),
            "page": max(1, idx // 250 + 1),
            "text": chunk_str,
            "token_count": end - idx,
        })
        idx += cfg.chunk_tokens - cfg.chunk_overlap_tokens

    return chunks


def build_context(chunks: list[dict], max_chunks: int | None = None) -> str:
    limit = max_chunks or cfg.max_chunks_for_analysis
    return "\n\n---\n\n".join(c["text"] for c in chunks[:limit])

# ─────────────────────────────────────────────────────────────────────────────
# Groq inference with retry + model fallback
# ─────────────────────────────────────────────────────────────────────────────

@retry(
    retry=retry_if_exception_type((RateLimitError, APIConnectionError)),
    wait=wait_exponential(multiplier=1, min=2, max=30),
    stop=stop_after_attempt(4),
    before_sleep=before_sleep_log(logger, logging.WARNING),
    reraise=True,
)
def _groq_chat(messages: list[dict], model: str | None = None) -> str:
    chosen = model or cfg.primary_model
    try:
        resp = groq_client.chat.completions.create(
            model=chosen,
            messages=messages,
            temperature=0.1,
            max_tokens=2048,
        )
        return resp.choices[0].message.content.strip()
    except APIStatusError as exc:
        if exc.status_code in (400, 429, 503) and chosen != cfg.fallback_model:
            logger.warning("Falling back from %s → %s (%s)", chosen, cfg.fallback_model, exc.status_code)
            resp = groq_client.chat.completions.create(
                model=cfg.fallback_model,
                messages=messages,
                temperature=0.1,
                max_tokens=2048,
            )
            return resp.choices[0].message.content.strip()
        raise


async def groq(messages: list[dict], model: str | None = None) -> str:
    """Async wrapper — runs blocking Groq call in the thread pool."""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, lambda: _groq_chat(messages, model))


def parse_json(raw: str, label: str) -> dict:
    """Strip markdown fences then JSON-parse; return error dict on failure."""
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        logger.error("parse_json(%s) failed: %s | raw=%s", label, exc, raw[:300])
        return {"error": f"JSON parse failed for {label}", "raw": raw[:500]}

# ─────────────────────────────────────────────────────────────────────────────
# Analysis functions — each is one Groq call
# ─────────────────────────────────────────────────────────────────────────────

async def classify(ctx: str) -> dict:
    raw = await groq([
        {
            "role": "system",
            "content": (
                "You are an expert legal analyst. Classify legal documents accurately. "
                "Return only valid JSON — no markdown, no explanation outside the JSON."
            ),
        },
        {
            "role": "user",
            "content": f"""Analyze this legal document and classify it.

DOCUMENT:
{ctx}

Return ONLY this JSON structure:
{{
  "type": "<Contract | NDA | Legal Brief | Court Filing | Compliance Doc | Other>",
  "confidence": <0.0 – 1.0>,
  "reasoning": "<2-3 sentences>",
  "subtype": "<e.g. Employment Contract, Software License, or null>",
  "jurisdiction_hint": "<governing law/state if identifiable, else null>"
}}""",
        },
    ])
    return parse_json(raw, "classification")


async def extract_terms(ctx: str) -> dict:
    raw = await groq([
        {
            "role": "system",
            "content": (
                "You are a meticulous legal paralegal. Extract structured key terms "
                "from legal documents. Return only valid JSON."
            ),
        },
        {
            "role": "user",
            "content": f"""Extract all key legal terms from this document.

DOCUMENT:
{ctx}

Return ONLY this JSON structure:
{{
  "parties": [{{"name": "", "role": "", "type": "Individual|Corporation|LLC|Government|Other"}}],
  "dates": [{{"label": "", "date": "", "significance": ""}}],
  "obligations": [{{"party": "", "obligation": "", "condition": ""}}],
  "payment_terms": [{{"amount": "", "currency": "", "schedule": "", "condition": ""}}],
  "liability_clauses": [{{"clause_summary": "", "capped": true, "cap_amount": ""}}],
  "termination_conditions": [""],
  "governing_law": "",
  "effective_date": "",
  "expiration_date": ""
}}""",
        },
    ])
    return parse_json(raw, "key_terms")


async def analyze_risk(ctx: str) -> dict:
    raw = await groq([
        {
            "role": "system",
            "content": (
                "You are a senior legal risk analyst. Identify clauses that create "
                "significant legal, financial, or operational risk. "
                "Rate each: CRITICAL, HIGH, MEDIUM, or LOW. Return only valid JSON."
            ),
        },
        {
            "role": "user",
            "content": f"""Perform a comprehensive risk analysis on this document.

DOCUMENT:
{ctx}

Flag clauses such as: unlimited liability, broad IP assignment, non-compete,
uncapped indemnification, unilateral amendment rights, mandatory arbitration,
automatic renewal, personal guarantee, waiver of jury trial.

Return ONLY this JSON structure:
{{
  "overall_risk_level": "<CRITICAL | HIGH | MEDIUM | LOW>",
  "risk_summary": "<2-3 sentence executive summary>",
  "flagged_clauses": [
    {{
      "clause_type": "",
      "risk_level": "<CRITICAL | HIGH | MEDIUM | LOW>",
      "excerpt": "<brief quote or description>",
      "explanation": "<why this is risky and for whom>",
      "recommended_action": ""
    }}
  ],
  "missing_protections": [""],
  "favorable_clauses": [""]
}}""",
        },
    ])
    return parse_json(raw, "risk_analysis")

# ─────────────────────────────────────────────────────────────────────────────
# Full analysis pipeline (runs in background)
# ─────────────────────────────────────────────────────────────────────────────

async def run_pipeline(doc_id: str) -> None:
    doc = store.get(doc_id)
    if not doc:
        return

    store[doc_id]["status"] = "processing"
    ctx = build_context(doc["chunks"])

    try:
        classification, key_terms, risk_analysis = await asyncio.gather(
            classify(ctx),
            extract_terms(ctx),
            analyze_risk(ctx),
        )
        store[doc_id].update({
            "classification": classification,
            "key_terms": key_terms,
            "risk_analysis": risk_analysis,
            "status": "complete",
            "analyzed_at": datetime.utcnow().isoformat() + "Z",
        })
        logger.info("Pipeline complete: %s", doc_id)
    except Exception as exc:
        logger.exception("Pipeline failed: %s", doc_id)
        store[doc_id].update({"status": "error", "error": str(exc)})

# ─────────────────────────────────────────────────────────────────────────────
# Pydantic response models (for Swagger schema generation)
# ─────────────────────────────────────────────────────────────────────────────

class HealthOut(BaseModel):
    status: str
    timestamp: str
    groq_model: str
    documents_in_store: int
    version: str

# ─────────────────────────────────────────────────────────────────────────────
# Routes
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/health", response_model=HealthOut, tags=["System"])
async def health():
    """
    Liveness + Groq connectivity check.
    Returns `status: healthy` when Groq responds; `degraded` otherwise.
    """
    ok = True
    try:
        await groq(
            [{"role": "user", "content": "Reply with: OK"}],
            model=cfg.primary_model,
        )
    except Exception:
        ok = False

    return HealthOut(
        status="healthy" if ok else "degraded",
        timestamp=datetime.utcnow().isoformat() + "Z",
        groq_model=cfg.primary_model,
        documents_in_store=len(store),
        version="1.0.0",
    )


@app.post("/documents/upload", tags=["Documents"], status_code=202)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(..., description="PDF file ≤ 10 MB"),
    auto_analyze: bool = True,
):
    """
    Upload a PDF document.

    - Extracts text with pdfplumber
    - Chunks into 500-token segments (50-token overlap)
    - Immediately classifies the document (single Groq call)
    - Kicks off full analysis pipeline in background (if `auto_analyze=true`)

    Poll `GET /documents/{doc_id}` until `status == "complete"`.
    """
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported.")

    raw_bytes = await file.read()
    if len(raw_bytes) > cfg.max_upload_bytes:
        raise HTTPException(413, f"File exceeds {cfg.max_upload_bytes // 1_048_576} MB limit.")

    try:
        full_text, pages = extract_text(raw_bytes)
    except Exception as exc:
        raise HTTPException(422, f"Could not parse PDF: {exc}")

    if not full_text.strip():
        raise HTTPException(422, "PDF has no extractable text (possibly a scanned image).")

    doc_id = str(uuid.uuid4())
    chunks = chunk_text(full_text)
    logger.info("Uploaded %s → doc_id=%s pages=%d chunks=%d", file.filename, doc_id, pages, len(chunks))

    store[doc_id] = {
        "doc_id": doc_id,
        "filename": file.filename,
        "upload_time": datetime.utcnow().isoformat() + "Z",
        "file_size_bytes": len(raw_bytes),
        "page_count": pages,
        "total_tokens": count_tokens(full_text),
        "chunk_count": len(chunks),
        "chunks": chunks,
        "full_text": full_text,
        "classification": None,
        "key_terms": None,
        "risk_analysis": None,
        "status": "uploaded",
        "analyzed_at": None,
        "error": None,
    }

    # Quick inline classification (1 call, fast)
    ctx4 = build_context(chunks, max_chunks=4)
    try:
        store[doc_id]["classification"] = await classify(ctx4)
        store[doc_id]["status"] = "classified"
    except Exception as exc:
        logger.warning("Inline classification failed for %s: %s", doc_id, exc)

    if auto_analyze:
        background_tasks.add_task(run_pipeline, doc_id)
        store[doc_id]["status"] = "processing"

    doc = store[doc_id]
    return {
        "doc_id": doc_id,
        "filename": file.filename,
        "status": doc["status"],
        "page_count": pages,
        "chunk_count": len(chunks),
        "total_tokens": doc["total_tokens"],
        "classification": doc["classification"],
        "message": (
            "Document uploaded. Full analysis running in background."
            if auto_analyze
            else "Document uploaded and classified."
        ),
        "links": {
            "self": f"/documents/{doc_id}",
            "analyze": f"/documents/{doc_id}/analyze",
        },
    }


@app.get("/documents", tags=["Documents"])
async def list_documents():
    """List all documents with summary metadata."""
    docs = [
        {
            "doc_id": d["doc_id"],
            "filename": d["filename"],
            "upload_time": d["upload_time"],
            "file_size_bytes": d["file_size_bytes"],
            "page_count": d["page_count"],
            "chunk_count": d["chunk_count"],
            "total_tokens": d.get("total_tokens"),
            "status": d["status"],
            "classification_type": (d["classification"] or {}).get("type"),
            "overall_risk_level": (d["risk_analysis"] or {}).get("overall_risk_level"),
        }
        for d in store.values()
    ]
    return {"count": len(docs), "documents": docs}


@app.get("/documents/{doc_id}", tags=["Documents"])
async def get_document(doc_id: str, include_text: bool = False):
    """
    Retrieve full analysis for a document.

    - Add `?include_text=true` to also return extracted text and chunks.
    - Poll this endpoint until `status == "complete"`.
    """
    doc = store.get(doc_id)
    if not doc:
        raise HTTPException(404, f"Document {doc_id} not found.")

    out = {k: doc[k] for k in (
        "doc_id", "filename", "upload_time", "file_size_bytes",
        "page_count", "chunk_count", "total_tokens", "status",
        "error", "classification", "key_terms", "risk_analysis", "analyzed_at",
    )}

    if include_text:
        out["full_text"] = doc["full_text"]
        out["chunks"] = doc["chunks"]

    return out


@app.post("/documents/{doc_id}/analyze", tags=["Documents"])
async def analyze_document(
    doc_id: str,
    background_tasks: BackgroundTasks,
    force: bool = False,
):
    """
    Trigger the full analysis pipeline (classify + extract + risk).

    - If `status == "complete"` and `force=false`, returns cached results.
    - Use `force=true` to re-run even if results exist.
    """
    doc = store.get(doc_id)
    if not doc:
        raise HTTPException(404, f"Document {doc_id} not found.")

    if doc["status"] == "processing":
        return {"doc_id": doc_id, "status": "processing", "message": "Analysis already in progress."}

    already_done = (
        doc["status"] == "complete"
        and doc["classification"]
        and doc["key_terms"]
        and doc["risk_analysis"]
    )
    if already_done and not force:
        return {
            "doc_id": doc_id,
            "status": "complete",
            "message": "Analysis already complete. Use ?force=true to re-run.",
            "classification": doc["classification"],
            "key_terms": doc["key_terms"],
            "risk_analysis": doc["risk_analysis"],
        }

    store[doc_id]["status"] = "processing"
    background_tasks.add_task(run_pipeline, doc_id)
    return {"doc_id": doc_id, "status": "processing", "message": "Analysis pipeline started."}


@app.post("/documents/{doc_id}/query", tags=["Documents"])
async def query_document(doc_id: str, question: str):
    """
    Ask a free-form legal question answered using the document's text (RAG).

    Pass `question` as a query parameter.
    """
    doc = store.get(doc_id)
    if not doc:
        raise HTTPException(404, f"Document {doc_id} not found.")

    ctx = build_context(doc["chunks"])

    try:
        answer = await groq([
            {
                "role": "system",
                "content": (
                    "You are a legal assistant. Answer questions using ONLY the document "
                    "content provided. If the document lacks sufficient information, say so. "
                    "Cite relevant sections when possible."
                ),
            },
            {
                "role": "user",
                "content": f"DOCUMENT:\n{ctx}\n\nQUESTION: {question}",
            },
        ])
    except Exception as exc:
        raise HTTPException(502, f"Groq API error: {exc}")

    return {
        "doc_id": doc_id,
        "question": question,
        "answer": answer,
        "chunks_used": min(cfg.max_chunks_for_analysis, len(doc["chunks"])),
    }


@app.post("/documents/batch/upload", tags=["Batch"], status_code=202)
async def batch_upload(
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
):
    """Upload up to 10 PDFs at once. All are analyzed in the background."""
    if len(files) > 10:
        raise HTTPException(400, "Maximum 10 files per batch.")

    results = []
    for file in files:
        try:
            raw = await file.read()
            if len(raw) > cfg.max_upload_bytes:
                results.append({"filename": file.filename, "error": "File too large"})
                continue
            full_text, pages = extract_text(raw)
            doc_id = str(uuid.uuid4())
            chunks = chunk_text(full_text)
            store[doc_id] = {
                "doc_id": doc_id, "filename": file.filename,
                "upload_time": datetime.utcnow().isoformat() + "Z",
                "file_size_bytes": len(raw), "page_count": pages,
                "total_tokens": count_tokens(full_text),
                "chunk_count": len(chunks), "chunks": chunks,
                "full_text": full_text, "classification": None,
                "key_terms": None, "risk_analysis": None,
                "status": "processing", "analyzed_at": None, "error": None,
            }
            background_tasks.add_task(run_pipeline, doc_id)
            results.append({"filename": file.filename, "doc_id": doc_id, "status": "processing"})
        except Exception as exc:
            results.append({"filename": file.filename, "error": str(exc)})

    return {"batch_count": len(files), "results": results}


@app.delete("/documents/{doc_id}", tags=["Documents"])
async def delete_document(doc_id: str):
    """Permanently remove a document and its analysis from the store."""
    if doc_id not in store:
        raise HTTPException(404, f"Document {doc_id} not found.")
    del store[doc_id]
    return {"doc_id": doc_id, "deleted": True}


# ── Error handlers ────────────────────────────────────────────────────────────

@app.exception_handler(RateLimitError)
async def handle_rate_limit(_req, exc):
    return JSONResponse(429, {"error": "Groq rate limit hit. Retry in a few seconds.", "detail": str(exc)})


@app.exception_handler(APIConnectionError)
async def handle_connection(_req, exc):
    return JSONResponse(502, {"error": "Cannot reach Groq API. Check your network and API key.", "detail": str(exc)})


# ── Dev entry point ───────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=cfg.api_port, reload=True)
