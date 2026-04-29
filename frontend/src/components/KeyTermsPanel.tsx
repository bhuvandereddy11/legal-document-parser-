import { useState } from "react";
import {
  Users, Calendar, ClipboardList, CreditCard,
  ShieldAlert, MoreHorizontal, Search,
} from "lucide-react";
import type { KeyTerms } from "../types";

interface Props { keyTerms: KeyTerms; }
type Tab = "parties" | "dates" | "obligations" | "payment" | "liability" | "other";

const TABS: { id: Tab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "parties",     label: "Parties",     Icon: Users },
  { id: "dates",       label: "Dates",       Icon: Calendar },
  { id: "obligations", label: "Obligations", Icon: ClipboardList },
  { id: "payment",     label: "Payment",     Icon: CreditCard },
  { id: "liability",   label: "Liability",   Icon: ShieldAlert },
  { id: "other",       label: "Other",       Icon: MoreHorizontal },
];

const Empty = ({ label }: { label: string }) => (
  <p className="text-sm text-gray-400 italic text-center py-8">No {label} found in this document.</p>
);

export default function KeyTermsPanel({ keyTerms }: Props) {
  const [tab,    setTab]    = useState<Tab>("parties");
  const [search, setSearch] = useState("");
  const q = search.toLowerCase();

  return (
    <div className="card overflow-hidden">
      {/* Tabs */}
      <div className="flex overflow-x-auto border-b border-gray-100 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/50">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => { setTab(id); setSearch(""); }}
            className={`tab-btn ${tab === id ? "tab-active" : "tab-idle"}`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Search bar */}
      <div className="px-4 py-2 border-b border-gray-50 dark:border-slate-700/50 bg-white dark:bg-slate-800">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter…"
            className="w-full pl-8 pr-3 py-1.5 text-sm bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 dark:text-gray-200"
          />
        </div>
      </div>

      {/* Content */}
      <div className="p-4 max-h-96 overflow-y-auto scrollbar-thin">

        {/* ── Parties ── */}
        {tab === "parties" && (
          keyTerms.parties.length === 0 ? <Empty label="parties" /> :
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-gray-400 border-b border-gray-100 dark:border-slate-700">
                <th className="text-left py-2 font-medium">Name</th>
                <th className="text-left py-2 font-medium">Role</th>
                <th className="text-left py-2 font-medium">Entity type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-slate-700/30">
              {keyTerms.parties
                .filter(p => !q || `${p.name} ${p.role} ${p.type}`.toLowerCase().includes(q))
                .map((p, i) => (
                  <tr key={i} className="hover:bg-gray-50 dark:hover:bg-slate-700/20">
                    <td className="py-2.5 pr-4 font-medium text-gray-800 dark:text-gray-200">{p.name}</td>
                    <td className="py-2.5 pr-4 text-brand-700 dark:text-brand-300">{p.role}</td>
                    <td className="py-2.5 text-gray-500">{p.type}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}

        {/* ── Dates ── */}
        {tab === "dates" && (
          keyTerms.dates.length === 0 ? <Empty label="dates" /> :
          <div className="space-y-2.5">
            {keyTerms.dates
              .filter(d => !q || `${d.label} ${d.date} ${d.significance}`.toLowerCase().includes(q))
              .map((d, i) => (
                <div key={i} className="flex gap-4 p-3 bg-gray-50 dark:bg-slate-700/30 rounded-lg">
                  <span className="font-mono text-xs bg-brand-100 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 px-2 py-1 rounded h-fit whitespace-nowrap">
                    {d.date}
                  </span>
                  <div>
                    <p className="font-medium text-sm text-gray-800 dark:text-gray-200">{d.label}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{d.significance}</p>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* ── Obligations ── */}
        {tab === "obligations" && (
          keyTerms.obligations.length === 0 ? <Empty label="obligations" /> :
          <div className="space-y-2">
            {keyTerms.obligations
              .filter(o => !q || `${o.party} ${o.obligation}`.toLowerCase().includes(q))
              .map((o, i) => (
                <div key={i} className="p-3 border border-gray-100 dark:border-slate-700 rounded-lg">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="badge bg-brand-100 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300">
                      {o.party}
                    </span>
                    {o.condition && o.condition !== "null" && (
                      <span className="text-xs text-gray-400 italic">if: {o.condition}</span>
                    )}
                  </div>
                  <p className="text-sm text-gray-700 dark:text-gray-300">{o.obligation}</p>
                </div>
              ))}
          </div>
        )}

        {/* ── Payment ── */}
        {tab === "payment" && (
          keyTerms.payment_terms.length === 0 ? <Empty label="payment terms" /> :
          <div className="space-y-2">
            {keyTerms.payment_terms
              .filter(p => !q || `${p.schedule} ${p.condition}`.toLowerCase().includes(q))
              .map((p, i) => (
                <div key={i} className="p-3 bg-gray-50 dark:bg-slate-700/30 rounded-lg text-sm grid grid-cols-2 gap-2">
                  {p.amount && (
                    <div>
                      <p className="text-xs text-gray-400 mb-0.5">Amount</p>
                      <p className="font-semibold text-gray-800 dark:text-gray-200">{p.currency} {p.amount}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs text-gray-400 mb-0.5">Schedule</p>
                    <p className="text-gray-700 dark:text-gray-300">{p.schedule}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-xs text-gray-400 mb-0.5">Condition</p>
                    <p className="text-gray-600 dark:text-slate-400">{p.condition}</p>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* ── Liability ── */}
        {tab === "liability" && (
          keyTerms.liability_clauses.length === 0 ? <Empty label="liability clauses" /> :
          <div className="space-y-2">
            {keyTerms.liability_clauses
              .filter(l => !q || l.clause_summary.toLowerCase().includes(q))
              .map((l, i) => (
                <div key={i} className="p-3 border border-gray-100 dark:border-slate-700 rounded-lg">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className={`badge ${l.capped ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"}`}>
                      {l.capped ? "Capped" : "Uncapped"}
                    </span>
                    {l.cap_amount && <span className="text-xs text-gray-400">Cap: {l.cap_amount}</span>}
                  </div>
                  <p className="text-sm text-gray-700 dark:text-gray-300">{l.clause_summary}</p>
                </div>
              ))}
          </div>
        )}

        {/* ── Other ── */}
        {tab === "other" && (
          <div className="space-y-3 text-sm">
            {[
              { label: "Governing Law",  val: keyTerms.governing_law },
              { label: "Effective Date", val: keyTerms.effective_date },
              { label: "Expiration",     val: keyTerms.expiration_date },
            ].filter(r => r.val).map(({ label, val }) => (
              <div key={label} className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-700/50">
                <span className="text-gray-500">{label}</span>
                <span className="font-medium text-gray-800 dark:text-gray-200">{val}</span>
              </div>
            ))}
            {keyTerms.termination_conditions.length > 0 && (
              <div className="pt-2">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Termination Conditions
                </p>
                <ul className="space-y-1">
                  {keyTerms.termination_conditions
                    .filter(t => !q || t.toLowerCase().includes(q))
                    .map((t, i) => (
                      <li key={i} className="flex gap-2 text-gray-600 dark:text-slate-400">
                        <span className="text-brand-500 shrink-0">•</span> {t}
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
