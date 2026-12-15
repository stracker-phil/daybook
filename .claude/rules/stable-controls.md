# Stable controls

UI changes follow [docs/ux.md → Stable controls](../../docs/ux.md#stable-controls):

- A click never changes what is under the cursor; clicking the same spot again does the same thing again.
- Lists and pickers keep their order while used; ticking an item changes only its box, and a ticked item keeps its row
  until the pointer leaves the list.
- Toggles keep their size (state by color, not by an added icon); optional buttons keep their slot.
- Hovering never moves anything: hover changes color only, never layout, scroll position or order.
- What appears fades in and what leaves fades out (`usePresence`); what moves glides (`useGlide`,
  `useListGlide`); height animates (`useHeightGlide`); durations come from `styles/motion.css` only.
- Folding into "…" follows the window width only, never a click.

Before finishing a UI change, click every new or changed control twice in the debug app and check that
nothing beside it moved (`scripts/dev/e2e.sh` checks the Daybook window).
