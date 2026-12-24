import { Spinner } from "@/components/ui/spinner";

export function Failure({ children }: { children: string | null }) {
  if (children === null) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}

/** In the middle of whatever space there is. */
export function Middle({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function Waiting({ children }: { children: string }) {
  return (
    <Middle>
      <Spinner aria-hidden="true" />
      <p role="status">{children}</p>
    </Middle>
  );
}
