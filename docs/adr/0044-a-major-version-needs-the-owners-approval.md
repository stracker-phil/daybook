# 0044. A major version needs the owner's approval

## Status

Accepted (2026-11-11), implemented. Inherited from the family catalog (release-versions; reference:
TimeTracker ADR 0047). Supersedes in part [ADR 0035](0035-every-release-build-gets-a-new-version.md) (the
bump rule); the rest of 0035 stands.

## Context

ADR 0035 made a break of existing use (CLI words, links, the HTTP API, stored data without migration, a
removed feature) a major bump, chosen from the log. Daybook is a personal tool with one user, who also writes
the scripts and shortcuts that use it, so such a break would release a new major version nobody asked for.

## Decision

- **Changes that break existing use are minor**, like new features and visible behavior.
- **A major bump needs the owner's explicit approval**, asked before releasing; never chosen from the log
  alone.
- Patch stays as it was: fixes, polish, performance and docs only.
- Rejected: keeping semver's strict meaning (it signals breakage to other consumers, which Daybook does not
  have).

## Consequences

- `ship-step` asks the owner before a `bun run release major`; `scripts/release.sh` still accepts `major`.
