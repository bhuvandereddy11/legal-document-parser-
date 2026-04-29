import { useState } from "react";
import {
  LayoutDashboard, Tag, AlertTriangle, Code2,
  Copy, Download, Printer, CheckCheck,
  Loader2, FileText, Clock, Hash, BookOpen,
} from "lucide-react";
import type { LegalDocument, RiskLevel } from "../types";
import ClassificationCard from "./ClassificationCard";
import KeyTermsPanel from "./KeyTermsPanel";
import RiskPanel from "./RiskPanel";
import { copyText, exportJSON, fmt, RISK_BADGE } from "../utils";

interface Props { doc: LegalDocument; }
type Tab = "overview" | "terms" | "risk" | "json";

const TABS: { id: Tab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview",     Icon: LayoutDashboard },
  { id: "terms",    label: "Key Terms",    Icon: Tag },
  { id: "risk",     label: "Risk Analysis",Icon: AlertTriangle },
  { id: "json",     label: "Raw JSON",     Icon: Code2 },
];

function Processing({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-20 text-gray-400">
      <Loader2 className="w-12 h-12 animate-spin text-brand-400" />
      <div className="text-center">
        <p className="font-semibold text-gray-600 dark:text-gray-400">Groq is analyzing…</p>
        <p className="text-sm mt-1 text-gray-400">{label ?? "This usually takes 3–8 seconds."}</p>
      </div>
    </div>
  );
}

export default function ResultsDashboard({ doc }: Props) {
  const [tab,    setTab]    = useState<Tab>("overview");
  const [copied, setCopied] = useState<string | null>(null);

  const processing = doc.status === "processing" || doc.status === "uploaded";

  const handleCopy = async (text: string, key: string) => {
    await copyText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const CopyBtn = ({ text, k }: { text: string; k: string }) => (
    <button
      onClick={() => handleCopy(text, k)}
      className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-slate-600 text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
    >
      {copied === k ? <CheckCheck className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
      {copied === k ? "Copied!" : "Copy"}
    </button>
  );

  const riskCounts = doc.risk_analysis?.flagged_clauses.reduce(
    (acc, c) => { acc[c.risk_level] = (acc[c.risk_level] || 0) + 1; return acc; },
    {} as Record<string, number>
  );

  return (
    <div className="card overflow-hidden">
      {/* ── Header ── */}
      <div className="px-5 py-4 border-b border-brand-800 bg-gradient-to-r from-brand-900 to-brand-800">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <FileText className="w-4 h-4 text-brand-300" />
              <h2 className="font-heading font-semibold text-white truncate">{doc.filename}</h2>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-300">
              <span className="flex items-center gap-1"><Clock   className="w-3 h-3" />{fmt.date(doc.upload_time)}</span>
              <span className="flex items-center gap-1"><BookOpen className="w-3 h-3" />{doc.page_count} pages</span>
              <span className="flex items-center gap-1"><Hash    className="w-3 h-3" />{doc.total_tokens?.toLocaleString()} tokens</span>
              <span>{fmt.bytes(doc.file_size_bytes)}</span>
            </div>
          </div>

          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => exportJSON(doc, `${doc.filename}.analysis.json`)}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-600 text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-600 text-white transition-colors print:hidden"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div className="flex overflow-x-auto border-b border-gray-100 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/50">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`tab-btn ${tab === id ? "tab-active" : "tab-idle"}`}
          >
            <Icon className="w-4 h-4" />
            {label}
            {id === "risk" && riskCounts?.CRITICAL && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-600 text-white">
                {riskCounts.CRITICAL}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Content ── */}
      <div className="p-5">

        {/* Overview */}
        {tab === "overview" && (
          <div className="space-y-4">
            {doc.classification
              ? <ClassificationCard classification={doc.classification} />
              : processing
              ? <Processing />
              : <p className="text-sm text-gray-400 italic">Classification not available.</p>
            }

            {/* Risk at-a-glance */}
            {doc.risk_analysis && (
              <div className="card p-4">
                <h3 className="font-heading font-semibold text-sm text-gray-700 dark:text-gray-300 mb-3">
                  Risk at a Glance
                </h3>
                <div className="grid grid-cols-4 gap-3">
                  {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as RiskLevel[]).map(lvl => (
                    <div key={lvl} className="text-center p-3 bg-gray-50 dark:bg-slate-700/40 rounded-xl">
                      <p className="text-2xl font-bold font-heading text-gray-800 dark:text-gray-100">
                        {riskCounts?.[lvl] ?? 0}
                      </p>
                      <span className={`badge mt-1 ${RISK_BADGE[lvl]}`}>{lvl}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-sm text-gray-500 dark:text-slate-400 leading-relaxed">
                  {doc.risk_analysis.risk_summary}
                </p>
              </div>
            )}

            {processing && !doc.classification && <Processing />}
          </div>
        )}

        {/* Key Terms */}
        {tab === "terms" && (
          doc.key_terms
            ? <div className="space-y-3">
                <div className="flex justify-end">
                  <CopyBtn text={JSON.stringify(doc.key_terms, null, 2)} k="terms" />
                </div>
                <KeyTermsPanel keyTerms={doc.key_terms} />
              </div>
            : processing
            ? <Processing label="Extracting parties, dates, and obligations…" />
            : <p className="text-sm text-gray-400 italic">Key terms not yet extracted.</p>
        )}

        {/* Risk */}
        {tab === "risk" && (
          doc.risk_analysis
            ? <div className="space-y-3">
                <div className="flex justify-end">
                  <CopyBtn text={JSON.stringify(doc.risk_analysis, null, 2)} k="risk" />
                </div>
                <RiskPanel riskAnalysis={doc.risk_analysis} />
              </div>
            : processing
            ? <Processing label="Scanning for high-risk clauses…" />
            : <p className="text-sm text-gray-400 italic">Risk analysis not yet available.</p>
        )}

        {/* Raw JSON */}
        {tab === "json" && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <CopyBtn text={JSON.stringify(doc, null, 2)} k="json" />
            </div>
            <pre className="bg-slate-950 text-green-400 rounded-xl p-4 text-xs font-mono leading-relaxed overflow-auto max-h-[520px] scrollbar-thin">
              {JSON.stringify(doc, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
