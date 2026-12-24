export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        className="fill-primary"
        d="M4 28V14a12 12 0 0 1 24 0v14h-8V16a4 4 0 0 0-8 0v12z"
      />
    </svg>
  );
}
