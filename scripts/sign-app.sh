#!/bin/zsh
# Signs a built Daybook bundle so macOS keeps its grants across rebuilds (ADR 0036): a grant belongs to the
# identifier and the signing certificate, not to the build. Uses $DAYBOOK_SIGN_IDENTITY, else a valid
# "Apple Development" certificate (Xcode → Settings → Accounts → Manage Certificates; a free Apple ID is
# enough), else the "Daybook Local Signing" certificate of scripts/create-signing-cert.sh, else signs ad hoc
# (the grant then lasts one build). Only the Apple certificate carries a Team ID, so its grants and the
# Keychain's "Always Allow" also survive the certificate's yearly renewal.
# Signs with the hardened runtime: no injected libraries or debugger attach. src-tauri/entitlements.plist, when
# present, grants what the runtime would block (AppleScript, Calendars; ADR 0037).
# Usage: scripts/sign-app.sh path/to/App.app bundle.identifier
set -e
APP=$1 IDENTIFIER=$2
IDENTITY=${DAYBOOK_SIGN_IDENTITY:-}
if [[ -z "$IDENTITY" ]]; then
  # By hash: an expired certificate of the same name would make the name ambiguous.
  IDENTITY=$(security find-identity -v -p codesigning | awk '/"Apple Development: / { print $2; exit }')
fi
if [[ -z "$IDENTITY" ]] && security find-identity -p codesigning | grep -q '"Daybook Local Signing"'; then
  IDENTITY="Daybook Local Signing"
fi
ENTITLEMENTS="${0:A:h:h}/src-tauri/entitlements.plist"
EXTRA=()
[[ -f "$ENTITLEMENTS" ]] && EXTRA=(--entitlements "$ENTITLEMENTS")
codesign --force --options runtime "${EXTRA[@]}" --sign "${IDENTITY:--}" --identifier "$IDENTIFIER" "$APP" 2>/dev/null
[[ -n "$IDENTITY" ]] || echo "Signed ad hoc: grant Accessibility again after each rebuild (see scripts/sign-app.sh)"
