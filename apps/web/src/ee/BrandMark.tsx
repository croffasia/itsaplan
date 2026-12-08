'use client';

// A placeholder mark until Zuna has a logo: a Z in a rounded square, in currentColor so it
// works in one color at any size. The caller sets size and color with className.
export default function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="3.5" y="3.5" width="25" height="25" rx="7" />
      <path d="M11 11h10L11 21h10" />
    </svg>
  );
}
