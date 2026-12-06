# 0044. Every release build gets a new version; a major needs the owner's approval

## Status

Accepted (2026-11-11), implemented. Inherited from the family catalog (release-versions). Owner's decision: the
first release is 1.0.0.

Updated (2026-12-06): folded in ADR 0035 (2026-11-10, every release build gets a new version). Its release
script holds and is in the Decision; its bump rule (a break of existing use is a major) is under Rejected.

## Context

`bun run release` rebuilt and installed the app under an unchanged 0.1.0, so installs could not be told apart
and it was unclear which commit the installed app runs. The build folder also grew to tens of GB. Daybook is a
personal tool with one user, who also writes the scripts and shortcuts that use it.

## Decision

- **`bun run release major|minor|patch|X.Y.Z`** (`scripts/release.sh`) is the only way to release. It needs a
  clean working tree, moves the version forward in `package.json`, `src-tauri/tauri.conf.json`,
  `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`, builds and installs (`scripts/install.sh`), commits
  "Release X.Y.Z" and tags `vX.Y.Z` locally (never pushed), then cleans the build folder
  (`scripts/clean-build.sh`). A failed build puts the version files back; a tagged version is never built again.
- **The bump is chosen from `git log v<last>..HEAD`**: minor for new features, visible behavior and changes that
  break existing use (CLI words, links, the HTTP API, stored data without migration, a removed feature); patch
  for fixes, polish, performance and docs only.
- **A major bump needs the owner's explicit approval**, asked before releasing; never chosen from the log alone.

## Rejected

- **Keep one version and rebuild:** what Daybook did; the installed app couldn't be traced to a commit.
- **A version from `git describe` at build time:** no files to bump, but the bundle, `Cargo.toml` and the
  CLI's `--version` would disagree with the sources.
- **A break of existing use is a major** (2026-11-10 to 2026-11-11): semver's strict meaning signals breakage
  to other consumers, which Daybook does not have; such a break would release a new major nobody asked for.

## Consequences

- The installed app's version names one commit, and `git log vA..vB` lists what a release brought.
- Every release adds a commit and a tag; a wrong bump is fixed by the next release, never by moving a tag.
- `ship-step` asks the owner before a `bun run release major`; `scripts/release.sh` still accepts `major`.
