/** A bar at the top of an editor, with content at both ends */
export function CodeBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="@container rounded-t-md border-b bg-muted/40">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1">
        {children}
      </div>
    </div>
  );
}
