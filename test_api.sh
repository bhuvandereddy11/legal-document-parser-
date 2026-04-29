#!/usr/bin/env bash
# Quick smoke-test script — run after `uvicorn main:app --reload`
BASE="http://localhost:8000"

echo "=== Health check ==="
curl -s "$BASE/health" | python3 -m json.tool

echo ""
echo "=== Upload a PDF ==="
# Replace sample.pdf with any real PDF on your machine
curl -s -X POST "$BASE/documents/upload" \
  -F "file=@sample.pdf" \
  -F "auto_analyze=true" | python3 -m json.tool

echo ""
echo "=== List all documents ==="
curl -s "$BASE/documents" | python3 -m json.tool
