/** "Current", in a context's colour: the given one's, else the current context's. */
export function CurrentMarker({ context }: { context?: string | null }) {
  return (
    <span className="current-marker" data-context={context ?? undefined}>
      Current
    </span>
  );
}
