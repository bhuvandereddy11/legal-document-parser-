# Legal Document Parser — LLM-Powered Extraction & Risk Analysis

> An end-to-end pipeline that ingests raw legal PDFs, extracts structured information using a large language model, and surfaces risk-rated clause analysis — all in under 5 seconds.

---

## Overview

This prototype demonstrates how modern LLM inference can replace brittle rule-based parsers for legal document understanding. The system handles the full pipeline: raw PDF → text extraction → token-aware chunking → parallel structured extraction via Groq's hosted LLM API.

The core insight is that legal documents are high-signal but low-volume text. A 70B-parameter instruction-tuned model running at 500+ tokens/second can deliver extraction quality that would otherwise require expensive fine-tuning or human review, at a fraction of the latency.

---

## Screenshots

| Upload & Classification | Key Terms Extraction |
|------------------------|----------------------|
| ![Upload](screenshots/Screenshot%202026-04-29%20at%204.29.31%20PM.png) | ![Classification](screenshots/Screenshot%202026-04-29%20at%204.29.40%20PM.png) |

| Risk Analysis | Clause Detail |
|--------------|---------------|
| ![Risk](screenshots/Screenshot%202026-04-29%20at%204.29.59%20PM.png) | ![Clause](screenshots/Screenshot%202026-04-29%20at%204.30.01%20PM.png) |

| Document Q&A (RAG) |
|--------------------|
| ![Query](screenshots/Screenshot%202026-04-29%20at%204.30.05%20PM.png) |

---

## Text Extraction Pipeline

### PDF → Raw Text

Extraction uses **pdfplumber**, which wraps `pdfminer.six` and provides character-level layout analysis. Unlike simple text readers, pdfplumber preserves reading order across multi-column layouts and tables — critical for contracts where clause numbering and indentation carry semantic meaning.

```python
def extract_text_from_pdf(file_bytes: bytes) -> tuple[str, int]:
    with pdfplumber.open(BytesIO(file_bytes)) as pdf:
        pages = [page.extract_text() or "" for page in pdf.pages]
        return "\n\n".join(pages), len(pdf.pages)
```

Image-only PDFs (scanned without OCR) are detected and rejected with a descriptive error — the system does not silently return empty extraction.

### Token-Aware Chunking

Legal documents frequently exceed the practical context window for structured extraction. The pipeline chunks text using **tiktoken** (`cl100k_base` encoding, matching the tokenizer used by the underlying LLaMA models) into 500-token segments with a 50-token overlap to prevent clause truncation at boundaries.

```python
def chunk_text(text: str, chunk_tokens: int = 500, overlap_tokens: int = 50) -> list[str]:
    enc = tiktoken.get_encoding("cl100k_base")
    tokens = enc.encode(text)
    chunks = []
    start = 0
    while start < len(tokens):
        end = min(start + chunk_tokens, len(tokens))
        chunks.append(enc.decode(tokens[start:end]))
        start += chunk_tokens - overlap_tokens
    return chunks
```

For analysis, the top 8 chunks are selected (fitting comfortably within an 8k context window), yielding a deterministic, reproducible extraction input.

---

## LLM Extraction Layer

### Model Selection

The primary model is `llama-3.3-70b-versatile` via Groq Cloud. This model was selected over alternatives for three reasons:

1. **Instruction following on structured output**: LLaMA 3.3 70B reliably returns valid JSON when prompted with `response_format: {"type": "json_object"}` — no post-processing regex needed.
2. **Legal reasoning quality**: Benchmarks and empirical testing show strong performance on clause classification, obligation extraction, and risk identification tasks comparable to GPT-4-class models.
3. **Inference speed**: Groq's LPU architecture delivers 500–700 tokens/second, making multi-call parallel pipelines practical in a real-time user context.

Automatic fallback to `llama-3.1-8b-instant` handles rate limits and service interruptions without surfacing errors to the user.

### Prompt Engineering

All prompts use `temperature=0.1` to minimize stochastic variation in extraction output. Legal extraction requires determinism — the same clause should always be rated the same risk level.

**Document Classification**
```
Analyze the following legal document excerpt and classify it.
Return JSON:
{
  "type": "<Contract|NDA|Legal Brief|Court Filing|Compliance Doc|Other>",
  "confidence": <0.0–1.0>,
  "reasoning": "...",
  "subtype": "...",
  "jurisdiction_hint": "..."
}
```

**Structured Key Terms Extraction**
```
Extract all key legal terms from the following document text.
Return structured JSON with:
  parties[]    — name, role, entity type
  dates[]      — label, date string, legal significance
  obligations[]
  payment_terms[]
  liability_clauses[]
  termination_conditions[]
  governing_law
  effective_date / expiration_date
```

**Risk Analysis**
```
Identify high-risk clauses. Focus on:
  - Unlimited or uncapped liability
  - Broad IP assignment (beyond project scope)
  - Non-compete / non-solicitation scope
  - Unilateral amendment rights
  - Mandatory arbitration with fee-shifting
  - Personal guarantee provisions

Rate each clause: CRITICAL / HIGH / MEDIUM / LOW
Return:
  overall_risk_level, risk_summary, flagged_clauses[],
  missing_protections[], favorable_clauses[]
```

### Parallel Extraction

Classification, key terms, and risk analysis run concurrently via `asyncio.gather`, reducing total wall-clock latency to a single LLM round-trip (~2–4 seconds) rather than three sequential calls (~8–12 seconds).

```python
classification, key_terms, risk_analysis = await asyncio.gather(
    classify_document(chunks),
    extract_key_terms(chunks),
    analyze_risks(chunks),
)
```

### Retry & Resilience

The Groq client is wrapped with **tenacity**:
- 4 retry attempts on `RateLimitError` and `APIConnectionError`
- Exponential backoff: 2s → 4s → 8s → 30s cap
- Automatic model downgrade on HTTP 429/503 (primary → fallback)

---

## RAG Document Q&A

Free-form legal questions are answered using retrieval-augmented generation: the top 8 chunks are retrieved by position (the document is short enough that dense retrieval adds no value over sliding-window selection), concatenated as context, and passed to the LLM with the user's question. This allows accurate, citation-grounded answers without hallucination of content not present in the document.

---

## API

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/documents/upload` | Upload PDF; triggers background analysis |
| `GET` | `/documents/{id}` | Retrieve full structured results |
| `GET` | `/documents` | List all documents |
| `POST` | `/documents/{id}/analyze` | Re-run analysis pipeline |
| `POST` | `/documents/{id}/query` | RAG question answering |
| `POST` | `/documents/batch/upload` | Batch ingest (up to 10 PDFs) |
| `DELETE` | `/documents/{id}` | Remove document from store |

Interactive docs: `http://localhost:8000/docs` (Swagger) · `http://localhost:8000/redoc`

---

## Tech Stack

| Component | Library | Role |
|-----------|---------|------|
| API framework | FastAPI 0.115 | Async HTTP, background tasks, request validation |
| LLM inference | Groq SDK 0.9 | Hosted LLaMA 3.3 70B via LPU hardware |
| PDF extraction | pdfplumber | Layout-aware text extraction from PDFs |
| PDF fallback | pypdf | Lightweight extraction for simple documents |
| Tokenization | tiktoken | Token counting for context-window-aware chunking |
| Retry logic | tenacity | Exponential backoff, rate-limit handling |
| Config | pydantic-settings | Typed environment variable management |
| ASGI server | uvicorn | Production-grade async server |

---

## Quick Start

**Prerequisites:** Python 3.11+, a [Groq API key](https://console.groq.com/keys)

```bash
git clone https://github.com/bhuvandereddy11/legal-document-parser-.git
cd legal-document-parser-

python -m venv venv && source venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Add GROQ_API_KEY to .env

uvicorn main:app --reload --port 8000
```

```bash
# Upload and analyze a PDF
curl -X POST http://localhost:8000/documents/upload \
  -F "file=@contract.pdf" \
  -F "auto_analyze=true"

# Retrieve results (replace DOC_ID)
curl http://localhost:8000/documents/DOC_ID

# Ask a question
curl -X POST "http://localhost:8000/documents/DOC_ID/query?question=What+are+the+termination+conditions%3F"
```

Frontend (React + TypeScript):

```bash
cd frontend && npm install && npm run dev
# http://localhost:5173
```

---

## Design Decisions & Trade-offs

**No vector database** — for documents under ~50 pages, positional chunk selection is equivalent to semantic retrieval. Adding pgvector would be the first scaling step for corpora of thousands of documents.

**In-memory store** — the `dict`-based document store is intentional for this prototype. Production replacement is a single swap to Redis (for ephemeral session storage) or PostgreSQL (for persistence and multi-user isolation).

**JSON response format enforcement** — using `response_format: {"type": "json_object"}` rather than parsing free-form text eliminates an entire category of extraction failures. The tradeoff is slightly higher token usage for the format scaffolding.

**70B over 8B** — the 70B model was retained despite higher cost because legal risk classification at the clause level requires nuanced reasoning that the 8B model consistently underperforms on. The 8B model is used only as a rate-limit fallback.

---

## License

MIT — built as a prototype for demonstration purposes.
