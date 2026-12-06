# AGENTS.md

Instructions for a coding agent that clones, builds or adapts Daybook. Humans: see [README.md](README.md).

Daybook is one developer's personal tool, published as source. There are no releases, binaries or support. As
shipped it builds and runs on **macOS on Apple Silicon** only; everything else is a port.

## Repository facts

- Tauri 2 app: Rust backend in `src-tauri/`, React 19 + TypeScript frontend in `src/`, bun as package manager.
- Rust owns all logic; React only renders. Read [docs/architecture.md](docs/architecture.md) before changing
  code, and the page of the layer you touch ([docs/README.md](docs/README.md) is the index).
- [CLAUDE.md](CLAUDE.md) and [.claude/rules/](.claude/rules/) are the maintainer's conventions (tests,
  commits, demo data). Follow them in this repo; in a fork, keep what serves you.
- IPC types in `src/api/types.gen.ts` are generated from Rust with ts-rs (`bun run types`); never edit them.
- The data is an Obsidian vault plus small JSON files in the config folder; there is no database
  ([ADR 0012](docs/adr/0012-vault-and-json-no-database.md)).

## Prerequisites (macOS)

| Tool | Check | Notes |
|---|---|---|
| Xcode Command Line Tools | `xcode-select -p` | `xcode-select --install` |
| rustup, stable toolchain | `rustup show` | `rust-toolchain.toml` pins `stable` with rustfmt and clippy. A Homebrew rustup is keg-only: put `/opt/homebrew/opt/rustup/bin` on `PATH` |
| bun | `bun --version` | |

## Clone and build

```sh
git clone <this repository>
cd daybook
git config --local commit.gpgsign false   # commits stay local and unsigned,
git config --local user.signingkey ""      # whatever the global git config signs with
bun install
scripts/create-signing-cert.sh   # once per Mac without an Apple Development certificate (ADR 0036)
bun run build:app                # debug bundle: src-tauri/target/debug/bundle/macos/Daybook (Debug).app
bun run release patch            # release bundle: src-tauri/target/release/bundle/macos/Daybook.app
```

The first Rust build takes several minutes. `bun run release major|minor|patch` needs a clean tree, moves the
version, commits "Release X.Y.Z" and tags it locally
([ADR 0044](docs/adr/0044-a-major-version-needs-the-owners-approval.md)); to build without a version, run
`bun tauri build && scripts/install.sh`. Both install the build (`scripts/install.sh`): the app in
`~/Applications` and the `daybook` command in `~/.local/bin` link to the release build (a `daybook` there that
the script didn't link stays unless `scripts/install.sh --replace-cli`), and a running release app restarts on
it. Debug builds are never installed; call them by path or start them with `scripts/dev/launch.sh`. They keep
their data in `~/Library/Application Support/com.philippstracker.daybook.debug/`, apart from the release
build's, and start with made-up demo data (a scratch vault, made-up calendar events, a TimeTracker stand-in;
[ADR 0033](docs/adr/0033-the-debug-build-runs-on-demo-data.md)).

## Verify

| Command | Expect |
|---|---|
| `bun run test` | Vitest and Rust unit tests pass |
| `bun run lint` | exits 0: types drift check, `tsc`, ESLint, `clippy -D warnings` |
| `cargo fmt --manifest-path src-tauri/Cargo.toml --check` | no differences |
| `bun run release patch` | `Daybook.app` in `src-tauri/target/release/bundle/`, a release commit and tag |

Try the app: `scripts/dev/launch.sh` starts the debug build next to the terminal without taking focus. Its
own data folder and socket keep the release app running beside it, with its data untouched.
[docs/testing.md](docs/testing.md) covers the suites and the scripts that drive the running app.

## Adapt

[docs/adapting.md](docs/adapting.md) lists every place that is specific to macOS or to the name, and the
Identity table for renaming the app (bundle id, binary, URL scheme, socket, paths). When done, run the Verify
table on the target platform and update the docs pages your change affects.
