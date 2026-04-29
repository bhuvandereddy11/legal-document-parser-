import { BadgeCheck, Globe, Info } from "lucide-react";
import type { Classification } from "../types";
import { DOC_COLORS, fmt } from "../utils";

interface Props { classification: Classification; }

const CONF_COLOR = (c: number) =>
  c >= 0.85 ? "bg-green-500" : c >= 0.6 ? "bg-yellow-500" : "bg-red-500";

export default function ClassificationCard({ classification }: Props) {
  const { type, confidence, reasoning, subtype, jurisdiction_hint } = classification;

  return (
    <div className="card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-heading font-semibold text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
          <BadgeCheck className="w-4 h-4 text-brand-500" />
          Document Classification
        </h3>
        <span className={`badge text-sm ${DOC_COLORS[type] ?? DOC_COLORS["Other"]}`}>
          {type}
        </span>
      </div>

      {subtype && (
        <p className="text-xs text-gray-500 dark:text-slate-400">
          <span className="font-medium text-gray-700 dark:text-gray-300">Subtype:</span>{" "}
          {subtype}
        </p>
      )}

      {/* Confidence bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-gray-500 dark:text-slate-400">Confidence</span>
          <span className="font-semibold text-gray-700 dark:text-gray-200">{fmt.pct(confidence)}</span>
        </div>
        <div className="h-2.5 bg-gray-100 dark:bg-slate-700 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${CONF_COLOR(confidence)}`}
            style={{ width: fmt.pct(confidence) }}
          />
        </div>
      </div>

      {/* Reasoning */}
      <div className="flex gap-2.5 bg-brand-50 dark:bg-brand-900/20 rounded-xl p-3.5">
        <Info className="w-4 h-4 text-brand-500 shrink-0 mt-0.5" />
        <p className="text-sm text-gray-600 dark:text-slate-300 leading-relaxed">{reasoning}</p>
      </div>

      {/* Jurisdiction */}
      {jurisdiction_hint && (
        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400">
          <Globe className="w-3.5 h-3.5 text-brand-400" />
          Governing law:{" "}
          <span className="font-medium text-gray-700 dark:text-gray-300">{jurisdiction_hint}</span>
        </div>
      )}
    </div>
  );
}
