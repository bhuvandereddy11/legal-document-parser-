import { useRef, useState } from "react";
import { MessageSquare, Send, Loader2, Bot, User } from "lucide-react";
import { api } from "../api/client";

interface Props { docId: string; }
interface QA   { q: string; a: string; }

const SUGGESTIONS = [
  "Who are the parties and what are their roles?",
  "What are the termination conditions?",
  "Is there a non-compete clause?",
  "What is the governing law?",
];

export default function QueryBox({ docId }: Props) {
  const [input,   setInput]   = useState("");
  const [history, setHistory] = useState<QA[]>([]);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const ask = async (question: string) => {
    if (!question.trim() || loading) return;
    setInput(""); setLoading(true); setError(null);

    try {
      const { answer } = await api.query(docId, question);
      setHistory(h => [...h, { q: question, a: answer }]);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch {
      setError("Query failed. Check the backend is running on port 8000.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3 border-b border-gray-100 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/50 flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-brand-500" />
        <h3 className="font-heading font-semibold text-sm text-gray-700 dark:text-gray-300">
          Ask the Document
        </h3>
        <span className="ml-auto text-xs text-gray-400">Powered by Groq RAG</span>
      </div>

      {/* Chat history */}
      <div className="max-h-72 overflow-y-auto p-4 space-y-4 scrollbar-thin">
        {history.length === 0 && (
          <div className="text-center py-4 space-y-3">
            <p className="text-xs text-gray-400">Ask any legal question about this document.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => ask(s)}
                  className="text-xs px-3 py-1.5 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 rounded-full hover:bg-brand-100 dark:hover:bg-brand-900/40 transition-colors border border-brand-200 dark:border-brand-800"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {history.map((qa, i) => (
          <div key={i} className="space-y-2">
            {/* User bubble */}
            <div className="flex justify-end gap-2 items-start">
              <div className="bg-brand-900 text-white text-sm px-4 py-2.5 rounded-2xl rounded-br-sm max-w-[85%] leading-relaxed">
                {qa.q}
              </div>
              <div className="w-7 h-7 bg-brand-900 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                <User className="w-3.5 h-3.5 text-white" />
              </div>
            </div>

            {/* AI bubble */}
            <div className="flex gap-2 items-start">
              <div className="w-7 h-7 bg-brand-100 dark:bg-brand-900/30 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
              </div>
              <div className="bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-gray-200 text-sm px-4 py-2.5 rounded-2xl rounded-tl-sm max-w-[85%] leading-relaxed whitespace-pre-wrap">
                {qa.a}
              </div>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex gap-2 items-center text-gray-400 pl-9">
            <Loader2 className="w-4 h-4 animate-spin text-brand-400" />
            <span className="text-xs">Groq is thinking…</span>
          </div>
        )}

        {error && (
          <p className="text-xs text-red-500 text-center bg-red-50 dark:bg-red-900/20 p-2 rounded-lg">
            {error}
          </p>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input row */}
      <div className="px-4 py-3 border-t border-gray-100 dark:border-slate-700 flex gap-2">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && !e.shiftKey && ask(input)}
          placeholder="e.g. What are the termination conditions?"
          disabled={loading}
          className="flex-1 text-sm px-3 py-2 rounded-lg bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 dark:text-gray-200 disabled:opacity-60"
        />
        <button
          onClick={() => ask(input)}
          disabled={!input.trim() || loading}
          className="btn-primary px-3 py-2"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
