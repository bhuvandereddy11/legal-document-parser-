import type { DocType, RiskLevel } from "../types";

// ── Formatters ────────────────────────────────────────────────────────────────

export const fmt = {
  bytes: (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1_048_576) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / 1_048_576).toFixed(2)} MB`;
  },
  date: (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      month: "short", day: "numeric", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    }),
  pct: (n: number) => `${Math.round(n * 100)}%`,
};

// ── Color maps ────────────────────────────────────────────────────────────────

export const DOC_COLORS: Record<DocType, string> = {
  "Contract":       "bg-blue-100    text-blue-800    dark:bg-blue-900/40    dark:text-blue-300",
  "NDA":            "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  "Legal Brief":    "bg-orange-100  text-orange-800  dark:bg-orange-900/40  dark:text-orange-300",
  "Court Filing":   "bg-purple-100  text-purple-800  dark:bg-purple-900/40  dark:text-purple-300",
  "Compliance Doc": "bg-teal-100    text-teal-800    dark:bg-teal-900/40    dark:text-teal-300",
  "Other":          "bg-gray-100    text-gray-700    dark:bg-gray-700/40    dark:text-gray-300",
};

export const RISK_CARD: Record<RiskLevel, string> = {
  CRITICAL: "bg-red-50    border-red-200    text-red-800    dark:bg-red-900/20    dark:border-red-800    dark:text-red-300",
  HIGH:     "bg-orange-50 border-orange-200 text-orange-800 dark:bg-orange-900/20 dark:border-orange-800 dark:text-orange-300",
  MEDIUM:   "bg-yellow-50 border-yellow-200 text-yellow-800 dark:bg-yellow-900/20 dark:border-yellow-800 dark:text-yellow-300",
  LOW:      "bg-green-50  border-green-200  text-green-800  dark:bg-green-900/20  dark:border-green-800  dark:text-green-300",
};

export const RISK_BADGE: Record<RiskLevel, string> = {
  CRITICAL: "bg-red-600    text-white",
  HIGH:     "bg-orange-500 text-white",
  MEDIUM:   "bg-yellow-500 text-white",
  LOW:      "bg-green-600  text-white",
};

export const RISK_ORDER: Record<RiskLevel, number> = {
  CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3,
};

export const RISK_BORDER_LEFT: Record<RiskLevel, string> = {
  CRITICAL: "border-l-red-500",
  HIGH:     "border-l-orange-500",
  MEDIUM:   "border-l-yellow-500",
  LOW:      "border-l-green-500",
};

// ── Clipboard + export ────────────────────────────────────────────────────────

export const copyText  = (s: string) => navigator.clipboard.writeText(s);

export const exportJSON = (data: unknown, name: string) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
};
