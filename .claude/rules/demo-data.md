# Demo data only

The repo is published as source. Nothing in it may carry the owner's real data, and the vault is real data
too.

- Code, comments, docs, ADRs, tests, fixtures, seeds, commit messages and screenshots use made-up values
  only: invented notes, projects, people, clients, companies, channels and dates. Use `example.com` addresses
  and hosts. Never copy a real note, vault name, customer, ticket key, Slack channel, path under the owner's
  home or token into the repo, not even as an example.
- The debug build never sees the owner's data
  ([ADR 0033](../../docs/adr/0033-the-debug-build-runs-on-demo-data.md)): it runs on its own data folder, starts
  from the demo seed in `src-tauri/src/demo/`, uses the scratch vault `~/Obsidian/Sandbox`, made-up calendar
  events and the TimeTracker stand-in. A real source only on its explicit switch, and never for anything
  that is committed.
- Screenshots that are committed (`docs/screens/`) come from the debug app on the demo day
  (`scripts/dev/demo/screens.sh`), never from the release app.
- When the owner shares real examples to explain a feature, translate them into neutral demo values before
  they reach a file.
