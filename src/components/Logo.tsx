// Original app mark: a location pin with a target ring inside.
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="lh-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#4338ca" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#lh-g)" />
      <path
        d="M32 12c-8.3 0-15 6.5-15 14.6C17 37.5 32 52 32 52s15-14.5 15-25.4C47 18.5 40.3 12 32 12z"
        fill="#fff"
      />
      <circle cx="32" cy="27" r="8" fill="none" stroke="#4f46e5" strokeWidth="3" />
      <circle cx="32" cy="27" r="2.6" fill="#f59e0b" />
    </svg>
  )
}
