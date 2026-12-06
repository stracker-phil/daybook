# 0036. Builds are signed with an Apple Development certificate

## Status

Accepted (2026-11-10). Inherited from the family catalog (signing).

## Context

Every build was signed with the self-signed "Daybook Local Signing" certificate. Privacy grants (Accessibility,
Calendars, Automation for Music and the browsers) survived rebuilds, but the Keychain admits an app without a
Team ID only by its code hash, so each new release build could ask for the login password before it read the
Slack token, and recreating the local certificate on another Mac or after a loss reset every grant.

## Decision

`scripts/sign-app.sh` signs with `$DAYBOOK_SIGN_IDENTITY`, else the first valid "Apple Development"
certificate (Xcode → Settings → Accounts → Manage Certificates; a free Apple ID is enough), picked by its
hash because an expired certificate may share its name, else the local certificate of
`scripts/create-signing-cert.sh`, else ad hoc. The Apple certificate carries a Team ID: macOS ties grants and
the Keychain's "Always Allow" to the team, not to one certificate or build. `create-signing-cert.sh` also
allows codesign to use the local key without a prompt (`allow_codesign`, repeated when run again).

## Alternatives

- **Keep the local certificate:** a Keychain prompt per release build, and grants tied to one key.
- **Developer ID and notarization:** for distribution, which Daybook doesn't do; needs a paid account.

## Consequences

- Switching to the Apple certificate asks for every grant once more (per build: release and debug are two
  apps); after that, rebuilds and the yearly certificate renewal keep them.
- No notarization: a Development certificate is for this Mac.
- The local certificate stays as the fallback for a Mac without an Apple ID in Xcode.
