import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, Terminal, XCircle } from "lucide-react";
import type { ToolTraceEntry } from "../types";

interface ToolTraceProps {
  trace: ToolTraceEntry[];
  defaultOpen?: boolean;
}

export function ToolTrace({ trace, defaultOpen = false }: ToolTraceProps) {
  const [open, setOpen] = useState(defaultOpen);
  if (!trace.length) return null;

  const hasError = trace.some((t) => t.ok === false);
  const running = trace.some((t) => t.running);

  return (
    <div
      className="mb-2.5 overflow-hidden rounded-xl border text-xs"
      style={{
        backgroundColor: "var(--surface-muted)",
        borderColor: "var(--border)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left transition hover:opacity-90"
      >
        <span className="flex flex-wrap items-center gap-2 font-semibold" style={{ color: "var(--text)" }}>
          <Terminal className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--primary)" }} />
          <span>
            {running
              ? "Running MCP tools…"
              : `${trace.length} MCP tool call${trace.length > 1 ? "s" : ""}`}
          </span>
          {hasError && (
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: "var(--danger-soft)",
                color: "var(--danger)",
              }}
            >
              guardrail blocked / error
            </span>
          )}
          {!running && !hasError && (
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: "var(--mint-soft)",
                color: "var(--mint-text)",
              }}
            >
              verified
            </span>
          )}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
        )}
      </button>

      {open && (
        <div className="border-t divide-y" style={{ borderColor: "var(--border)" }}>
          {trace.map((entry, idx) => (
            <div
              key={`${entry.tool}-${idx}`}
              className="px-3 py-2 space-y-1"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {entry.running ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" style={{ color: "var(--amber)" }} />
                  ) : entry.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--mint)" }} />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--danger)" }} />
                  )}
                  <code className="font-mono font-bold truncate" style={{ color: "var(--text)" }}>
                    {entry.tool}
                  </code>
                </div>
                {entry.duration_ms !== undefined && (
                  <span className="text-[10px] tabular-nums shrink-0" style={{ color: "var(--text-muted)" }}>
                    {entry.duration_ms} ms
                  </span>
                )}
              </div>
              {entry.summary && (
                <p
                  className="text-[11px]"
                  style={{ color: entry.ok === false ? "var(--danger)" : "var(--text-secondary)" }}
                >
                  {entry.summary}
                </p>
              )}
              {Object.keys(entry.arguments || {}).length > 0 && (
                <pre
                  className="overflow-x-auto rounded-lg border px-2 py-1 text-[10px]"
                  style={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-muted)",
                  }}
                >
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
