/** The Pala mark: a frost crystal in a winter-blue disc (same drawing as app/icon.svg). */
export function Logo({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={className}>
      <circle cx="16" cy="16" r="15" fill="var(--surface-2)" stroke="var(--accent)" strokeWidth="2" />
      <path d="M16 6v20M7.3 11l17.4 10M7.3 21l17.4-10" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
