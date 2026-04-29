import { useState } from "react";
import {
  AlertTriangle, ChevronDown,
  CheckCircle2, XCircle, ShieldCheck,
} from "lucide-react";
import type { FlaggedClause, RiskAnalysis, RiskLevel } from "../types";
import { RISK_BADGE, RISK_BORDER_LEFT, RISK_CARD, RISK_ORDER } from "../utils";

interface Props { riskAnalysis: RiskAnalysis; }

function RiskCard({ clause }: { clause: FlaggedClause }) {
  const [open, setOpen] = useState(clause.risk_level === "CRITICAL");

  return (
    <div className={`rounded-xl border overflow-hidden ${RISK_CARD[clause.risk_level]}`}>
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
      >
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span className="flex-1 font-semibold text-sm">{clause.clause_type}</span>
        <span className={`badge ${RISK_BADGE[clause.risk_level]}`}>
          {clause.risk_level}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-current/10 pt-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest opacity-50 mb-1">
              Clause excerpt
            </p>
            <blockquote className="text-sm italic opacity-80 border-l-2 border-current pl-3 leading-relaxed">
              {clause.excerpt}
            </blockquote>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest opacity-50 mb-1">
              Why it's risky
            </p>
            <p className="text-sm opacity-90 leading-relaxed">{clause.explanation}</p>
          </div>

          <div className="flex gap-2.5 bg-white/30 dark:bg-black/10 rounded-lg p-3">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="text-sm font-medium">{clause.recommended_action}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function countByLevel(clauses: FlaggedClause[]) {
  const counts: Record<RiskLevel, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  clauses.forEach(c => counts[c.risk_level]++);
  return counts;
}

export default function RiskPanel({ riskAnalysis }: Props) {
  const { overall_risk_level, risk_summary, flagged_clauses, missing_protections, favorable_clauses } = riskAnalysis;
  const counts = countByLevel(flagged_clauses);
  const sorted = [...flagged_clauses].sort((a, b) => RISK_ORDER[a.risk_level] - RISK_ORDER[b.risk_level]);

  return (
    <div className="space-y-4">
      {/* Banner */}
      <div className={`card p-5 border-l-4 ${RISK_BORDER_LEFT[overall_risk_level]}`}>
        <div className="flex items-start justify-between gap-3 mb-2">
          <h3 className="font-heading font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-brand-500" />
            Risk Summary
          </h3>
          <span className={`badge ${RISK_BADGE[overall_risk_level]}`}>
            {overall_risk_level} RISK
          </span>
        </div>

        <p className="text-sm text-gray-600 dark:text-slate-300 mb-3 leading-relaxed">
          {risk_summary}
        </p>

        <div className="flex flex-wrap gap-2 items-center">
          {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as RiskLevel[]).map(level =>
            counts[level] > 0 && (
              <span key={level} className={`badge ${RISK_BADGE[level]}`}>
                {counts[level]} {level}
              </span>
            )
          )}
          <span className="text-xs text-gray-400">
            ({flagged_clauses.length} clause{flagged_clauses.length !== 1 ? "s" : ""} flagged)
          </span>
        </div>
      </div>

      {/* Flagged clauses */}
      <div className="space-y-2">
        <h4 className="font-heading font-semibold text-xs text-gray-500 uppercase tracking-widest">
          Flagged Clauses
        </h4>
        {sorted.length === 0
          ? <p className="text-sm text-gray-400 italic">No high-risk clauses detected.</p>
          : sorted.map((c, i) => <RiskCard key={i} clause={c} />)
        }
      </div>

      {/* Missing protections */}
      {missing_protections.length > 0 && (
        <div className="card p-4 space-y-2">
          <h4 className="font-heading font-semibold text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
            <XCircle className="w-4 h-4 text-red-500" />
            Missing Protections
          </h4>
          <ul className="space-y-1">
            {missing_protections.map((item, i) => (
              <li key={i} className="flex gap-2 text-sm text-gray-600 dark:text-slate-400">
                <span className="text-red-400 shrink-0">✕</span> {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Favorable clauses */}
      {favorable_clauses.length > 0 && (
        <div className="card p-4 space-y-2">
          <h4 className="font-heading font-semibold text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-green-500" />
            Favorable Clauses
          </h4>
          <ul className="space-y-1">
            {favorable_clauses.map((item, i) => (
              <li key={i} className="flex gap-2 text-sm text-gray-600 dark:text-slate-400">
                <span className="text-green-500 shrink-0">✓</span> {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
