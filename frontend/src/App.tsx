import { FileSearch2 } from "lucide-react";
import Navbar from "./components/Navbar";
import UploadZone from "./components/UploadZone";
import Sidebar from "./components/Sidebar";
import ResultsDashboard from "./components/ResultsDashboard";
import QueryBox from "./components/QueryBox";
import { useDocs } from "./context/DocumentContext";

function EmptyState() {
  return (
    <div className="card flex flex-col items-center justify-center gap-4 p-12 text-center text-gray-400 dark:text-slate-500 min-h-[420px]">
      <FileSearch2 className="w-16 h-16 opacity-20" />
      <div>
        <p className="font-heading font-semibold text-lg text-gray-500 dark:text-gray-400">
          Select a document to view analysis
        </p>
        <p className="text-sm mt-1 max-w-xs">
          Upload a PDF on the left, or click any document in the sidebar to see
          its classification, key terms, and risk analysis.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const { activeDoc } = useDocs();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1 max-w-screen-xl mx-auto w-full px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">

          {/* Left — upload + history */}
          <div className="space-y-4">
            <UploadZone />
            <Sidebar />
          </div>

          {/* Right — results */}
          <div className="space-y-4">
            {activeDoc ? (
              <>
                <ResultsDashboard doc={activeDoc} />
                {activeDoc.status === "complete" && (
                  <QueryBox docId={activeDoc.doc_id} />
                )}
              </>
            ) : (
              <EmptyState />
            )}
          </div>
        </div>
      </main>

      <footer className="border-t border-gray-200 dark:border-slate-800 py-4 print:hidden">
        <p className="text-center text-xs text-gray-400 dark:text-slate-500">
          LexisNexis Protégé Demo &nbsp;·&nbsp; Powered by{" "}
          <span className="text-brand-500 font-medium">Groq — llama-3.3-70b-versatile</span>
          &nbsp;·&nbsp; Interview-ready MVP
        </p>
      </footer>
    </div>
  );
}
