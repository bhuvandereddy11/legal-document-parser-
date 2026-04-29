// ── Domain types ──────────────────────────────────────────────────────────────

export type DocStatus   = "uploaded" | "classified" | "processing" | "complete" | "error";
export type RiskLevel   = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type DocType     = "Contract" | "NDA" | "Legal Brief" | "Court Filing" | "Compliance Doc" | "Other";

// ── Sub-models ────────────────────────────────────────────────────────────────

export interface Classification {
  type: DocType;
  confidence: number;
  reasoning: string;
  subtype?: string | null;
  jurisdiction_hint?: string | null;
}

export interface Party        { name: string; role: string; type: string; }
export interface LegalDate    { label: string; date: string; significance: string; }
export interface Obligation   { party: string; obligation: string; condition?: string | null; }
export interface PaymentTerm  { amount?: string | null; currency?: string | null; schedule: string; condition: string; }
export interface LiabilityClause { clause_summary: string; capped: boolean; cap_amount?: string | null; }

export interface KeyTerms {
  parties:               Party[];
  dates:                 LegalDate[];
  obligations:           Obligation[];
  payment_terms:         PaymentTerm[];
  liability_clauses:     LiabilityClause[];
  termination_conditions:string[];
  governing_law?:        string | null;
  effective_date?:       string | null;
  expiration_date?:      string | null;
}

export interface FlaggedClause {
  clause_type:        string;
  risk_level:         RiskLevel;
  excerpt:            string;
  explanation:        string;
  recommended_action: string;
}

export interface RiskAnalysis {
  overall_risk_level:  RiskLevel;
  risk_summary:        string;
  flagged_clauses:     FlaggedClause[];
  missing_protections: string[];
  favorable_clauses:   string[];
}

// ── Document (full store entry) ───────────────────────────────────────────────

export interface LegalDocument {
  doc_id:          string;
  filename:        string;
  upload_time:     string;
  file_size_bytes: number;
  page_count:      number;
  chunk_count:     number;
  total_tokens?:   number;
  status:          DocStatus;
  error?:          string | null;
  classification?: Classification | null;
  key_terms?:      KeyTerms | null;
  risk_analysis?:  RiskAnalysis | null;
  analyzed_at?:    string | null;
}

// ── API response types ────────────────────────────────────────────────────────

export interface UploadResponse {
  doc_id:        string;
  filename:      string;
  status:        DocStatus;
  page_count:    number;
  chunk_count:   number;
  total_tokens?: number;
  classification?: Classification | null;
  message:       string;
}

export interface ListResponse {
  count:     number;
  documents: LegalDocument[];
}
