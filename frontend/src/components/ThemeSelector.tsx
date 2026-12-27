import { Monitor, Moon, Sun } from "lucide-react";
import type { ThemeMode } from "../types";

interface ThemeSelectorProps {
  theme: ThemeMode;
  onChange: (next: ThemeMode) => void;
}

const OPTIONS: { mode: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { mode: "light", label: "Light", Icon: Sun },
  { mode: "dark", label: "Dark", Icon: Moon },
  { mode: "system", label: "System", Icon: Monitor },
];

export function ThemeSelector({ theme, onChange }: ThemeSelectorProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Color theme"
      className="inline-flex items-center rounded-full p-0.5 border"
      style={{
        backgroundColor: "var(--surface-muted)",
        borderColor: "var(--border)",
      }}
    >
      {OPTIONS.map(({ mode, label, Icon }) => {
        const active = theme === mode;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            onClick={() => onChange(mode)}
            className="flex h-7 w-7 items-center justify-center rounded-full transition"
            style={{
              backgroundColor: active ? "var(--surface)" : "transparent",
              color: active ? "var(--primary)" : "var(--text-muted)",
              boxShadow: active ? "var(--shadow-xs)" : "none",
            }}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}
