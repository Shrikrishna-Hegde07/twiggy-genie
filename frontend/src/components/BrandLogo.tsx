import React from "react";

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Original Twiggy Genie brand mark: stylized serving cloche merged with a
 * subtle genie-lamp spout & mint aroma leaf. Zero Swiggy/Zomato likeness.
 */
export function BrandLogo({ compact = false, className = "" }: BrandLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
        style={{ backgroundColor: "var(--primary)" }}
        aria-hidden="true"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Rising steam spark (genie accent) */}
          <path
            d="M12 3.2C12.7 4.7 13.7 5.2 14.5 5.6C13.7 6 12.7 6.5 12 8C11.3 6.5 10.3 6 9.5 5.6C10.3 5.2 11.3 4.7 12 3.2Z"
            fill="#A7F3D0"
          />
          {/* Dome / Cloche */}
          <path
            d="M5 15.5C5 11.91 8.134 9 12 9C15.866 9 19 11.91 19 15.5V16H5V15.5Z"
            fill="white"
          />
          {/* Genie saucer base */}
          <path
            d="M3.5 17.5C3.5 16.95 3.95 16.5 4.5 16.5H19.5C20.05 16.5 20.5 16.95 20.5 17.5C20.5 18.05 20.05 18.5 19.5 18.5H4.5C3.95 18.5 3.5 18.05 3.5 17.5Z"
            fill="white"
            fillOpacity="0.92"
          />
          {/* Subtle mint smile curve */}
          <path
            d="M9.5 13.5C10.2 12.6 11 12.2 12 12.2"
            stroke="#169E74"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className="font-display text-[17px] font-extrabold tracking-tight"
            style={{ color: "var(--text)" }}
          >
            Twiggy<span style={{ color: "var(--primary)" }}> Genie</span>
          </span>
          <span
            className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--mint-text)" }}
          >
            AI Food Companion
          </span>
        </span>
      )}
    </span>
  );
}
