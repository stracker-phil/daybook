# 0060. A purple tint on the sidebar and the Settings page list tells Daybook apart

## Status

Accepted (2026-12-15). Inherits the family decision `app-identity`.

## Context

Daybook, Launcher and TimeTracker share one layout and one dark sidebar, so at a glance across the screen they
looked the same.

## Decision

Daybook's signature hue is Apple's purple, as `--app-hue` in the content palettes (`#af52de` light, `#bf5af2`
dark). `--sidebar-bg` and `--settings-nav-bg` keep their neutral grey's OKLCH lightness and take the hue's
hue and a share of its chroma: 6% on a light surface, 12% on a dark one
(`oklch(from var(--app-hue) <L> calc(c * 0.12) h)`). This varies the catalog's `color-mix`: mixing lifts the
dark sidebar's lightness, and the indigo accent, at 3.18:1 on the grey, fell below 3:1. Nothing else takes the hue: the accent stays the owner's choice and the context colours
stay the contexts'. `src/styles/contrast.test.ts` checks the text and the hues on the tinted surfaces.

- Rejected: a coloured strip or a logo in the sidebar (web chrome; competes with the content); a fixed accent
  (the accent is the owner's).

## Consequences

The sidebar reads slightly purple in every scheme; where the sidebar is the window's vibrant material, the
material shows instead and carries no tint.
