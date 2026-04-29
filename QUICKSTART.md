# Quick Start — LexisNexis Protégé Demo

Get from zero to a running legal document analysis platform in under 5 minutes.

---

## Step 1: Get a Groq API Key (free)

1. Visit **https://console.groq.com/keys**
2. Sign up / log in
3. Click **Create API Key** → copy it

---

## Step 2: Start the Backend

```bash
cd legal-doc-platform

# Create and activate virtual environment
python -m venv venv && source venv/bin/activate

# Install all dependencies
pip install -r requirements.txt

# Set your API key
echo "GROQ_API_KEY=gsk_your_key_here" > .env

# Launch
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

**Verify it's working:**
```bash
curl http://localhost:8000/health
# Expected: {"status":"healthy", ...}
```

---

## Step 3: Start the Frontend

```bash
cd legal-doc-ui

# Install dependencies (first time only)
npm install

# Launch dev server
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Step 4: Upload Your First Document

### Via the UI
1. Open **http://localhost:5173**
2. Drag a PDF onto the upload zone (or click to browse)
3. Click **Upload & Analyze**
4. Watch the sidebar — the document appears immediately with a spinner
5. Results populate in ~5–10 seconds under Overview → Key Terms → Risk Analysis tabs

### Via cURL
```bash
# Upload
curl -X POST http://localhost:8000/documents/upload \
  -F "file=@/path/to/contract.pdf"

# Copy the doc_id from the response, then poll:
curl http://localhost:8000/documents/<doc_id>

# Ask a question about the document:
curl -X POST "http://localhost:8000/documents/<doc_id>/query?question=Who+are+the+parties%3F"
```

---

## What You'll See

```
Classification  →  NDA · 94% confidence
                   "Mutual non-disclosure agreement between two corporations..."

Key Terms       →  Parties: Acme Corp (Disclosing), Jane Doe (Receiving)
                   Effective: Jan 1 2025 · Expires: Jan 1 2027
                   Governing Law: California

Risk Analysis   →  ⚠ CRITICAL: Broad IP Assignment
                      "All inventions conceived during engagement..."
                      → Negotiate to limit to directly related work
                   ⚠ HIGH: Uncapped Indemnification
                   ✓ Favorable: Mutual obligations, 2-year confidentiality sunset
```

---

## Interactive API Docs

| URL | Interface |
|-----|-----------|
| http://localhost:8000/docs | Swagger UI — try every endpoint live |
| http://localhost:8000/redoc | ReDoc — clean reference docs |

---

## Common Issues

| Problem | Fix |
|---------|-----|
| `GROQ_API_KEY not set` | Add key to `.env` file and restart server |
| `Backend offline` indicator | Check backend is running on port 8000 |
| `PDF empty or image-only` | Use a PDF with selectable text (not a scanned image) |
| `Module not found` | Run `pip install -r requirements.txt` again |
| `Port 8000 in use` | `lsof -ti:8000 \| xargs kill` then restart |
| Frontend can't reach backend | Check CORS — backend allows all origins in dev mode |

---

## Running Both with One Command

Create `start.sh` in the root:

```bash
#!/usr/bin/env bash
echo "Starting backend..."
cd legal-doc-platform && source venv/bin/activate && \
  python -m uvicorn main:app --host 0.0.0.0 --port 8000 &

echo "Starting frontend..."
cd legal-doc-ui && npm run dev &

echo ""
echo "  Backend:  http://localhost:8000"
echo "  Frontend: http://localhost:5173"
echo "  API Docs: http://localhost:8000/docs"
echo ""
echo "Press Ctrl+C to stop both."
wait
```

```bash
chmod +x start.sh && ./start.sh
```
