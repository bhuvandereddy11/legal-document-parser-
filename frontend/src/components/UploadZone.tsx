import { useCallback, useRef, useState } from "react";
import {
  Upload, FileText, X, CheckCircle2,
  AlertCircle, Loader2, CloudUpload,
} from "lucide-react";
import { useUpload } from "../hooks/useUpload";
import { fmt } from "../utils";

export default function UploadZone() {
  const { phase, progress, error, lastDocId, upload, reset } = useUpload();
  const [drag, setDrag]   = useState(false);
  const [file, setFile]   = useState<File | null>(null);
  const inputRef          = useRef<HTMLInputElement>(null);

  const pickFile = (f: File) => { setFile(f); reset(); };

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) pickFile(f);
  }, []);

  const handleUpload = () => { if (file) upload(file); };

  const handleClear = () => { setFile(null); reset(); if (inputRef.current) inputRef.current.value = ""; };

  const uploading = phase === "uploading";
  const success   = phase === "success";
  const failed    = phase === "error";

  const zoneCls = [
    "relative border-2 border-dashed rounded-2xl transition-all duration-200",
    drag    ? "border-brand-500 bg-brand-50 dark:bg-brand-900/20 scale-[1.01]" :
    success ? "border-green-400 bg-green-50 dark:bg-green-900/10" :
    failed  ? "border-red-400   bg-red-50   dark:bg-red-900/10"   :
              "border-gray-300 dark:border-slate-600 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/10",
  ].join(" ");

  return (
    <div className="card p-5 space-y-4">
      <h2 className="font-heading font-semibold text-base text-brand-900 dark:text-brand-200 flex items-center gap-2">
        <CloudUpload className="w-5 h-5" />
        Upload Legal Document
      </h2>

      {/* Drop zone */}
      <div
        className={zoneCls}
        onDrop={onDrop}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
      >
        <label className="flex flex-col items-center justify-center gap-3 py-10 px-6 cursor-pointer select-none">
          {success ? (
            <CheckCircle2 className="w-12 h-12 text-green-500" />
          ) : failed ? (
            <AlertCircle className="w-12 h-12 text-red-500" />
          ) : (
            <Upload className={`w-12 h-12 transition-colors ${drag ? "text-brand-500" : "text-gray-300 dark:text-slate-600"}`} />
          )}

          <div className="text-center space-y-0.5">
            {success && (
              <>
                <p className="font-semibold text-green-700 dark:text-green-400">Uploaded successfully!</p>
                <p className="text-xs text-gray-500 font-mono">
                  ID: {lastDocId?.slice(0, 8)}…
                </p>
              </>
            )}
            {failed && (
              <>
                <p className="font-semibold text-red-700 dark:text-red-400">Upload failed</p>
                <p className="text-sm text-red-600 dark:text-red-300">{error}</p>
              </>
            )}
            {!success && !failed && (
              <>
                <p className="font-medium text-gray-700 dark:text-gray-300">
                  {drag ? "Drop your PDF here" : "Drag & drop PDF here"}
                </p>
                <p className="text-sm text-gray-400">
                  or <span className="text-brand-600 dark:text-brand-400 underline font-medium">browse files</span>
                </p>
                <p className="text-xs text-gray-400 pt-1">PDF only · Max 10 MB</p>
              </>
            )}
          </div>

          {!success && !failed && (
            <input
              ref={inputRef}
              type="file"
              accept=".pdf"
              className="hidden"
              disabled={uploading}
              onChange={e => { const f = e.target.files?.[0]; if (f) pickFile(f); }}
            />
          )}
        </label>
      </div>

      {/* File preview */}
      {file && !success && (
        <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-slate-700/40 rounded-xl border border-gray-200 dark:border-slate-600">
          <FileText className="w-8 h-8 text-brand-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{file.name}</p>
            <p className="text-xs text-gray-500">{fmt.bytes(file.size)}</p>
          </div>
          {!uploading && (
            <button onClick={handleClear} className="p-1 rounded hover:bg-gray-200 dark:hover:bg-slate-600 text-gray-400">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Progress bar */}
      {uploading && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-gray-500">
            <span className="flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              Uploading &amp; classifying…
            </span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-brand-600 to-brand-400 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Action button */}
      {success || failed ? (
        <button onClick={handleClear} className="btn-ghost w-full">
          Upload another document
        </button>
      ) : (
        <button
          onClick={handleUpload}
          disabled={!file || uploading}
          className="btn-primary w-full"
        >
          {uploading
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Processing…</>
            : <><Upload className="w-4 h-4" /> Upload &amp; Analyze</>}
        </button>
      )}
    </div>
  );
}
