import { Search, X } from "lucide-react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder = "Search restaurants, biryani, dosa, paneer…",
  autoFocus = false,
  className = "",
}: SearchBarProps) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 transition focus-within:ring-2 ${className}`}
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
        ["--tw-ring-color" as string]: "var(--primary-ring)",
      }}
    >
      <Search className="h-4.5 w-4.5 shrink-0" style={{ color: "var(--text-muted)" }} />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-sm focus:outline-none"
        style={{ color: "var(--text)" }}
        aria-label={placeholder}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="rounded-full p-1 transition hover:opacity-80"
          style={{ color: "var(--text-muted)" }}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </form>
  );
}
