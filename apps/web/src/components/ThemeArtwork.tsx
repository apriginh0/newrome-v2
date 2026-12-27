/**
 * Original theme-responsive inline SVG brand marks and decorative motifs.
 * 100% local, zero external requests, zero font licensing risk.
 */
export function ThemeBrandMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span className="theme-brand-mark inline-flex items-center justify-center">
      {/* Default / Classic NewRome emblem */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`theme-emblem theme-emblem-default ${className}`}
      >
        <path
          d="M12 2.5L20 6.5V12.5C20 17.2 16.6 20.6 12 21.8C7.4 20.6 4 17.2 4 12.5V6.5L12 2.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 16V8.5L15.5 16V8.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Sol de Olinda: colonial azulejo sun tile */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`theme-emblem theme-emblem-olinda ${className}`}
      >
        <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M12 2.5V5.2M12 18.8V21.5M2.5 12H5.2M18.8 12H21.5M5.3 5.3L7.2 7.2M16.8 16.8L18.7 18.7M18.7 5.3L16.8 7.2M7.2 16.8L5.3 18.7"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>

      {/* Manguebeat: parabolic antenna & radio wave */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`theme-emblem theme-emblem-manguebeat ${className}`}
      >
        <path
          d="M5 17C5 10.9 9.9 6 16 6"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M8.8 17C8.8 13 12 9.8 16 9.8"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <circle cx="16.5" cy="14.5" r="2" fill="currentColor" />
        <path
          d="M12 20H19M15.5 16.5V20"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>

      {/* Cordel & Xilogravura: carved diamond booklet stamp */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`theme-emblem theme-emblem-cordel ${className}`}
      >
        <rect x="3" y="3" width="18" height="18" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
        <path d="M12 5.5L18.5 12L12 18.5L5.5 12L12 5.5Z" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="2" fill="currentColor" />
      </svg>
    </span>
  );
}

/**
 * Subtle decorative ornament rendered inside EmptyState cards to give each theme
 * a distinct editorial identity without cluttering dense legal tables.
 */
export function ThemeEmptyOrnament() {
  return (
    <svg
      viewBox="0 0 120 12"
      fill="none"
      aria-hidden="true"
      className="theme-empty-ornament mt-3 h-3 w-28 text-brand-500/50"
    >
      <path d="M0 6H44M76 6H120" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M60 1.5L64.5 6L60 10.5L55.5 6L60 1.5Z" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="49" cy="6" r="1.4" fill="currentColor" />
      <circle cx="71" cy="6" r="1.4" fill="currentColor" />
    </svg>
  );
}
