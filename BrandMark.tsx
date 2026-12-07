export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="tm-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22b8ff" />
          <stop offset="1" stopColor="#2447e0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill="url(#tm-g)" />
      <path d="M22.5 6 11 22.5h8L17.5 34 29 17.5h-8z" fill="#fff" />
    </svg>
  );
}
