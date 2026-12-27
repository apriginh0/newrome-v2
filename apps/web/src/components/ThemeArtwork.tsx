/**
 * Original theme-responsive inline SVG brand marks and regional illustrations.
 * 100% local, zero external requests, zero third-party image dependencies.
 */
export function ThemeBrandMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span className="theme-brand-mark inline-flex items-center justify-center">
      {/* Default / Classic NewRome shield */}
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
 * Theme-specific compact SVG illustrations for EmptyState, Onboarding, and Login screens.
 * Each regional theme displays its own original visual language while keeping dense legal
 * workspaces completely uncluttered.
 */
export function ThemeEmptyOrnament() {
  return (
    <div className="mt-3 flex justify-center text-brand-600/60 dark:text-brand-400/60">
      {/* Default: subtle geometric justice balance line */}
      <svg
        viewBox="0 0 120 20"
        fill="none"
        aria-hidden="true"
        className="theme-emblem theme-emblem-default h-5 w-28"
      >
        <path
          d="M8 10H46M74 10H112"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path d="M60 4L66 10L60 16L54 10L60 4Z" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="60" cy="10" r="1.5" fill="currentColor" />
      </svg>

      {/* Sol de Olinda: colonial roof arches & azulejo tile */}
      <svg
        viewBox="0 0 160 28"
        fill="none"
        aria-hidden="true"
        className="theme-emblem theme-emblem-olinda h-7 w-40"
      >
        <path
          d="M12 22C12 14 20 8 28 8C36 8 44 14 44 22M44 22C44 14 52 8 60 8C68 8 76 14 76 22"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <circle cx="80" cy="13" r="4.5" stroke="currentColor" strokeWidth="1.4" />
        <path
          d="M80 4V6.5M80 19.5V22M71 13H73.5M86.5 13H89"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path
          d="M84 22C84 14 92 8 100 8C108 8 116 14 116 22M116 22C116 14 124 8 132 8C140 8 148 14 148 22"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>

      {/* Manguebeat: mangrove roots + parabolic radio wave */}
      <svg
        viewBox="0 0 160 28"
        fill="none"
        aria-hidden="true"
        className="theme-emblem theme-emblem-manguebeat h-7 w-40"
      >
        <path
          d="M10 18Q28 10 46 18T82 18T118 18T150 18"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path
          d="M70 14C70 8.5 74.5 4 80 4C85.5 4 90 8.5 90 14"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M74 14C74 10.7 76.7 8 80 8C83.3 8 86 10.7 86 14"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <circle cx="80" cy="14" r="2" fill="currentColor" />
        <path
          d="M80 16V24M74 24H86"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>

      {/* Cordel & Xilogravura: woodcut border frame with carved star */}
      <svg
        viewBox="0 0 160 28"
        fill="none"
        aria-hidden="true"
        className="theme-emblem theme-emblem-cordel h-7 w-40"
      >
        <path
          d="M6 14H56M104 14H154"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeDasharray="4 3"
        />
        <rect x="66" y="4" width="28" height="20" stroke="currentColor" strokeWidth="1.6" />
        <path d="M80 7L87 14L80 21L73 14L80 7Z" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="80" cy="14" r="2" fill="currentColor" />
        <path
          d="M62 8L66 14L62 20M98 8L94 14L98 20"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
