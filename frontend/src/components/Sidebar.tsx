import {
  FileText, Trash2, Clock,
  CheckCircle2, Loader2, AlertCircle, ChevronRight,
} from "lucide-react";
import { useDocs } from "../context/DocumentContext";
import { DOC_COLORS, fmt, RISK_BADGE } from "../utils";
import type { DocStatus, RiskLevel } from "../types";

function StatusDot({ status }: { status: DocStatus }) {
  if (status === "complete")   return <CheckCircle2 className="w-3.5 h-3.5 text-green-500  shrink-0" />;
  if (status === "processing" || status === "uploaded")
    return <Loader2 className="w-3.5 h-3.5 text-brand-500 shrink-0 animate-spin" />;
  if (status === "error")      return <AlertCircle  className="w-3.5 h-3.5 text-red-500    shrink-0" />;
  return <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />;
}

export default function Sidebar() {
  const { docs, activeId, setActiveId, removeDoc } = useDocs();

  if (docs.length === 0) {
    return (
      <div className="card p-6 flex flex-col items-center justify-center gap-3 text-center text-gray-400 dark:text-slate-500 min-h-[180px]">
        <FileText className="w-9 h-9" />
        <p className="text-sm leading-relaxed">No documents yet.<br />Upload a PDF to begin.</p>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60">
        <h3 className="font-heading font-semibold text-xs text-gray-500 dark:text-slate-400 uppercase tracking-widest">
          Documents ({docs.length})
        </h3>
      </div>

      <ul className="divide-y divide-gray-50 dark:divide-slate-700/40 max-h-[calc(100vh-360px)] overflow-y-auto scrollbar-thin">
        {docs.map(doc => {
          const active   = doc.doc_id === activeId;
          const riskLvl  = doc.risk_analysis?.overall_risk_level as RiskLevel | undefined;
          const docType  = doc.classification?.type;

          return (
            <li key={doc.doc_id}>
              <button
                onClick={() => setActiveId(doc.doc_id)}
                className={`w-full text-left px-4 py-3.5 transition-colors group relative border-l-2 ${
                  active
                    ? "border-brand-500 bg-brand-50 dark:bg-brand-900/20"
                    : "border-transparent hover:bg-gray-50 dark:hover:bg-slate-700/20"
                }`}
              >
                {/* Row 1 */}
                <div className="flex items-center gap-2">
                  <StatusDot status={doc.status} />
                  <span className="flex-1 text-sm font-medium text-gray-800 dark:text-gray-200 truncate">
                    {doc.filename}
                  </span>
                  <button
                    onClick={e => { e.stopPropagation(); removeDoc(doc.doc_id); }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-400 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <ChevronRight className={`w-3.5 h-3.5 text-gray-300 transition-transform ${active ? "rotate-90 text-brand-500" : ""}`} />
                </div>

                {/* Row 2 — badges */}
                <div className="mt-1.5 flex flex-wrap gap-1.5 pl-5">
                  {docType && (
                    <span className={`badge ${DOC_COLORS[docType] ?? DOC_COLORS["Other"]}`}>
                      {docType}
                    </span>
                  )}
                  {riskLvl && (
                    <span className={`badge ${RISK_BADGE[riskLvl]}`}>
                      {riskLvl}
                    </span>
                  )}
                </div>

                {/* Row 3 — meta */}
                <div className="mt-1 pl-5 flex gap-2 text-[11px] text-gray-400">
                  <span>{fmt.bytes(doc.file_size_bytes)}</span>
                  <span>·</span>
                  <span>{fmt.date(doc.upload_time)}</span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
