# 0035. Every release build gets a new version

## Status

Accepted (2026-11-10). Inherited from Taskboard ADR 0054. Owner's decision: the first release is 1.0.0.

## Context

`bun run release` rebuilt and installed the app under an unchanged 0.1.0, so installs could not be told apart
and it was unclear which commit the installed app runs. The build folder also grew to tens of GB.

## Decision

`bun run release major|minor|patch|X.Y.Z` (`scripts/release.sh`) is the only way to release. It needs a clean
working tree, moves the version forward in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`
and `src-tauri/Cargo.lock`, builds and installs (`scripts/install.sh`), commits "Release X.Y.Z" and tags
`vX.Y.Z` locally (never pushed), then cleans the build folder (`scripts/clean-build.sh`). A failed build puts
the version files back; a tagged version is never built again.

The bump is chosen from `git log v<last>..HEAD`: major if existing use breaks (CLI words, links, the HTTP
API, stored data without migration, a removed feature), minor for new features or visible behavior, patch
otherwise.

## Alternatives

- **Keep one version and rebuild:** what Daybook did; the installed app couldn't be traced to a commit.
- **A version from `git describe` at build time:** no files to bump, but the bundle, `Cargo.toml` and the
  CLI's `--version` would disagree with the sources.

## Consequences

- The installed app's version names one commit, and `git log vA..vB` lists what a release brought.
- Every release adds a commit and a tag; a wrong bump is fixed by the next release, never by moving a tag.
