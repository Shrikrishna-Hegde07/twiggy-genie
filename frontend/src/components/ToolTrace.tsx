import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, Terminal, XCircle } from "lucide-react";
import type { ToolTraceEntry } from "../types";

interface ToolTraceProps {
  trace: ToolTraceEntry[];
}

export function ToolTrace({ trace }: ToolTraceProps) {
  const [open, setOpen] = useState(false);
  if (!trace.length) return null;

  const hasError = trace.some((t) => t.ok === false);
  const running = trace.some((t) => t.running);

  return (
    <div className="mb-2.5 rounded-xl border border-stone-200/90 bg-stone-50/90 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left transition hover:bg-stone-100/80 rounded-xl"
      >
        <span className="flex items-center gap-2 font-medium text-stone-700">
          <Terminal className="h-3.5 w-3.5 text-[#E3410D]" />
          <span>
            {running
              ? "Running MCP tools…"
              : `${trace.length} MCP tool call${trace.length > 1 ? "s" : ""}`}
          </span>
          {hasError && (
            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
              blocked / error
            </span>
          )}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-stone-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-stone-400" />
        )}
      </button>

      {open && (
        <div className="border-t border-stone-200/70 divide-y divide-stone-200/60">
          {trace.map((entry, idx) => (
            <div key={`${entry.tool}-${idx}`} className="px-3 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {entry.running ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600 shrink-0" />
                  ) : entry.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                  )}
                  <code className="font-mono font-semibold text-stone-900">
                    {entry.tool}
                  </code>
                </div>
                {entry.duration_ms !== undefined && (
                  <span className="text-[10px] text-stone-400 shrink-0">
                    {entry.duration_ms} ms
                  </span>
                )}
              </div>
              {entry.summary && (
                <p
                  className={`text-[11px] ${
                    entry.ok === false ? "text-rose-700" : "text-stone-600"
                  }`}
                >
                  {entry.summary}
                </p>
              )}
              {Object.keys(entry.arguments || {}).length > 0 && (
                <pre className="overflow-x-auto rounded bg-white px-2 py-1 text-[10px] text-stone-500 border border-stone-200/70">
                  {JSON.stringify(entry.arguments)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
