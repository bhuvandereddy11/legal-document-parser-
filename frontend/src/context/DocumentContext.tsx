import React, {
  createContext, useCallback, useContext,
  useEffect, useRef, useState,
} from "react";
import type { LegalDocument } from "../types";
import { api } from "../api/client";

// ── Shape ─────────────────────────────────────────────────────────────────────

interface Ctx {
  docs:        LegalDocument[];
  activeId:    string | null;
  activeDoc:   LegalDocument | null;
  darkMode:    boolean;
  backendOk:   boolean;
  addDoc:      (d: LegalDocument) => void;
  removeDoc:   (id: string) => Promise<void>;
  setActiveId: (id: string | null) => void;
  toggleDark:  () => void;
  refreshDoc:  (id: string) => Promise<void>;
  refreshAll:  () => Promise<void>;
}

const DocumentContext = createContext<Ctx | null>(null);

const POLL_MS = 2_000;

// ── Provider ──────────────────────────────────────────────────────────────────

export function DocumentProvider({ children }: { children: React.ReactNode }) {
  const [docs,      setDocs]      = useState<LegalDocument[]>([]);
  const [activeId,  setActiveId]  = useState<string | null>(null);
  const [darkMode,  setDarkMode]  = useState(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
  const [backendOk, setBackendOk] = useState(true);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Sync dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const refreshDoc = useCallback(async (id: string) => {
    try {
      const updated = await api.get(id);
      setDocs(prev => prev.map(d => d.doc_id === id ? updated : d));
      setBackendOk(true);
    } catch {
      setBackendOk(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const { documents } = await api.list();
      setDocs(documents);
      setBackendOk(true);
    } catch {
      setBackendOk(false);
    }
  }, []);

  // Auto-poll processing documents
  useEffect(() => {
    const pending = docs
      .filter(d => d.status === "processing" || d.status === "uploaded")
      .map(d => d.doc_id);

    if (pending.length === 0) {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      return;
    }
    if (pollRef.current) return;

    pollRef.current = setInterval(() => pending.forEach(refreshDoc), POLL_MS);
    return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [docs, refreshDoc]);

  // Load existing docs on mount
  useEffect(() => { refreshAll(); }, [refreshAll]);

  const addDoc = useCallback((doc: LegalDocument) => {
    setDocs(prev => {
      const exists = prev.some(d => d.doc_id === doc.doc_id);
      return exists
        ? prev.map(d => d.doc_id === doc.doc_id ? doc : d)
        : [doc, ...prev];
    });
    setActiveId(doc.doc_id);
  }, []);

  const removeDoc = useCallback(async (id: string) => {
    try { await api.delete(id); } catch { /* ignore */ }
    setDocs(prev => prev.filter(d => d.doc_id !== id));
    setActiveId(prev => prev === id ? null : prev);
  }, []);

  const activeDoc = docs.find(d => d.doc_id === activeId) ?? null;

  return (
    <DocumentContext.Provider value={{
      docs, activeId, activeDoc, darkMode, backendOk,
      addDoc, removeDoc, setActiveId,
      toggleDark: () => setDarkMode(v => !v),
      refreshDoc, refreshAll,
    }}>
      {children}
    </DocumentContext.Provider>
  );
}

export function useDocs() {
  const ctx = useContext(DocumentContext);
  if (!ctx) throw new Error("useDocs must be inside DocumentProvider");
  return ctx;
}
