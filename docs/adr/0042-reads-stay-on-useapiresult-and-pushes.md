# 0042. Reads stay on `useApiResult` and pushed events

## Status

Accepted (2026-11-10). Considered and declined the family catalog's reads option TanStack Query (Taskboard's);
takes its option Store + pushes.

## Context

Taskboard reads its data through TanStack Query: caching, refetching and invalidation for data the page pulls
from SQLite. Daybook's data is mostly pushed by Rust (the hub view, status, timer, settings; `usePushed`),
and the few pulls (`useApiResult`) are one-shot reads of an overlay or a Settings page.

## Decision

No TanStack Query. Reads keep `useApiResult` (Burrow's since 2026-12-06, `lib/useApiResult.ts` before) and pushed events through `lib/usePushed.ts`.

## Alternatives

- **TanStack Query:** aligns the siblings, but adds a cache in front of data Rust already pushes, a dependency
  and a second way to read.

## Consequences

- If Daybook starts pulling large or paged data, this is revisited in a new record.
