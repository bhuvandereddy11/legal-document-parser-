import { useCallback, useState } from "react";
import { api } from "../api/client";
import { useDocs } from "../context/DocumentContext";
import type { LegalDocument } from "../types";

const MAX_BYTES = 10 * 1024 * 1024;

type Phase = "idle" | "uploading" | "success" | "error";

export function useUpload() {
  const { addDoc } = useDocs();
  const [phase,     setPhase]    = useState<Phase>("idle");
  const [progress,  setProgress] = useState(0);
  const [error,     setError]    = useState<string | null>(null);
  const [lastDocId, setLastDocId]= useState<string | null>(null);

  const upload = useCallback(async (file: File) => {
    setError(null);

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files are supported."); setPhase("error"); return;
    }
    if (file.size > MAX_BYTES) {
      setError("File exceeds the 10 MB limit."); setPhase("error"); return;
    }

    setPhase("uploading");

    // Animated fake-progress tick to 85 %
    let tick = 0;
    const timer = setInterval(() => {
      tick++;
      setProgress(Math.min(85, tick * 6));
    }, 200);

    try {
      const res = await api.upload(file);
      clearInterval(timer);
      setProgress(100);

      const skeleton: LegalDocument = {
        doc_id:          res.doc_id,
        filename:        res.filename,
        upload_time:     new Date().toISOString(),
        file_size_bytes: file.size,
        page_count:      res.page_count,
        chunk_count:     res.chunk_count,
        total_tokens:    res.total_tokens,
        status:          res.status,
        classification:  res.classification ?? null,
        key_terms:       null,
        risk_analysis:   null,
      };

      addDoc(skeleton);
      setLastDocId(res.doc_id);
      setPhase("success");
    } catch (err: unknown) {
      clearInterval(timer);
      setProgress(0);
      const msg = err instanceof Error ? err.message : "Upload failed. Is the backend running?";
      setError(msg);
      setPhase("error");
    }
  }, [addDoc]);

  const reset = useCallback(() => {
    setPhase("idle"); setProgress(0); setError(null); setLastDocId(null);
  }, []);

  return { phase, progress, error, lastDocId, upload, reset };
}
