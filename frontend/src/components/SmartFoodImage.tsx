import { useEffect, useState } from "react";
import { UtensilsCrossed } from "lucide-react";

interface SmartFoodImageProps {
  src: string;
  alt: string;
  className?: string;
  aspectClass?: string;
  fallbackLabel?: string;
  priority?: boolean;
}

/**
 * Responsive, lazy-loaded food image with graceful SVG/surface fallback so
 * missing or failed URLs never leave broken image icons or layout shifts.
 */
export function SmartFoodImage({
  src,
  alt,
  className = "",
  aspectClass = "aspect-[4/3]",
  fallbackLabel,
  priority = false,
}: SmartFoodImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden ${aspectClass} ${className}`}
      style={{ backgroundColor: "var(--surface-cream)" }}
    >
      {!failed ? (
        <img
          src={src}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center">
          <UtensilsCrossed className="h-7 w-7 opacity-40" style={{ color: "var(--primary)" }} />
          {fallbackLabel && (
            <span
              className="text-xs font-semibold line-clamp-1"
              style={{ color: "var(--text-secondary)" }}
            >
              {fallbackLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
