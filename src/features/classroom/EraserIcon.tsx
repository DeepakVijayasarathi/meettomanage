/** A block eraser with a solid tip, so it reads as an eraser at toolbar size. */
export function EraserIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d="M14 3l7 7-10 10H8l-5-5z" />
      <path d="M3 15l5-5 7 7-4 3H8z" fill="currentColor" />
      <path d="M11 20h10" />
    </svg>
  );
}
