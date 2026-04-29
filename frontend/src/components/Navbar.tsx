import { Scale, Moon, Sun, Wifi, WifiOff } from "lucide-react";
import { useDocs } from "../context/DocumentContext";

export default function Navbar() {
  const { docs, darkMode, toggleDark, backendOk } = useDocs();
  const complete = docs.filter(d => d.status === "complete").length;

  return (
    <header className="sticky top-0 z-50 bg-brand-900 dark:bg-brand-950 shadow-lg print:hidden">
      <div className="max-w-screen-xl mx-auto px-4 h-16 flex items-center justify-between">

        {/* Logo */}
        <div className="flex items-center gap-3">
          <div className="bg-brand-500 rounded-lg p-1.5">
            <Scale className="w-5 h-5 text-white" />
          </div>
          <div className="leading-none">
            <span className="font-heading font-bold text-white text-lg tracking-tight">LexisNexis</span>
            <span className="font-heading font-light text-brand-300 text-lg ml-1">Protégé</span>
            <span className="ml-2 text-[10px] font-bold bg-brand-700 text-brand-200 px-2 py-0.5 rounded-full uppercase tracking-wider">
              Demo
            </span>
          </div>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-3">
          {docs.length > 0 && (
            <div className="hidden sm:flex items-center gap-3 text-sm text-brand-300">
              <span><span className="text-white font-semibold">{docs.length}</span> docs</span>
              <span className="text-brand-700">|</span>
              <span><span className="text-white font-semibold">{complete}</span> analyzed</span>
            </div>
          )}

          {/* Groq badge */}
          <span className="hidden md:inline-flex items-center gap-1.5 text-xs bg-brand-800 text-brand-300 px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />
            llama-3.3-70b
          </span>

          {/* Backend status */}
          <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full ${
            backendOk
              ? "bg-green-900/50 text-green-300"
              : "bg-red-900/50   text-red-300"
          }`}>
            {backendOk
              ? <Wifi    className="w-3 h-3" />
              : <WifiOff className="w-3 h-3" />}
            {backendOk ? "Online" : "Offline"}
          </div>

          {/* Dark mode */}
          <button
            onClick={toggleDark}
            className="p-2 rounded-lg text-brand-300 hover:text-white hover:bg-brand-800 transition-colors"
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
