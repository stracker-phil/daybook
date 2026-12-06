import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { settingsPages } from "../../registry/settingsPages";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { registerCoreSettingsPages } from "./pages";
import { SettingsWindow } from "./SettingsWindow";

/** Its rows are rewritten next and indexed then. */
const NOT_INDEXED = new Set(["shortcuts"]);

const anchored = () => [...document.querySelectorAll<HTMLElement>("[data-anchor]")];

/** The title a row or group is known by on screen. */
function shownTitle(element: HTMLElement): string | undefined {
  const text = element.matches(".settings-row") ? element.querySelector(".settings-row__text > :first-child") : element.querySelector(":scope > h3");
  return text?.textContent ?? undefined;
}

/** Rows with a label, outside the parts the search finds by their page only (`Unindexed`). */
const labelledRows = () =>
  [...document.querySelectorAll<HTMLElement>(".settings-row")].filter((row) => row.querySelector(":scope > .settings-row__text") && !row.closest(".settings-unindexed"));

async function renderPage(id: string) {
  resetStore({ settings: settings() });
  render(<SettingsWindow request={{ id }} onOpen={() => {}} />);
  await screen.findByRole("heading", { level: 2 });
  await act(async () => {});
}

const pageRows = (id: string) => settingsPages().find((page) => page.id === id)?.rows ?? [];
const indexedPages = () => settingsPages().map((page) => page.id).filter((id) => !NOT_INDEXED.has(id));

registerCoreSettingsPages();
afterEach(() => vi.clearAllMocks());

describe("the Settings search index", () => {
  it.each(indexedPages())("page %s has an entry for every anchored row or group it shows, under the same title", async (id) => {
    await renderPage(id);

    for (const element of anchored()) {
      const anchor = element.dataset.anchor!;
      const entry = pageRows(id).find((row) => row.id === anchor);
      expect(entry, `page "${id}" shows "${anchor}" but registers no row with that id`).toBeDefined();
      expect(entry?.title, `page "${id}", row "${anchor}": the entry's title differs from the title shown`).toBe(shownTitle(element));
    }
  });

  it.each(indexedPages())("page %s shows every row it registers, except those that wait under another row", async (id) => {
    await renderPage(id);

    const shown = new Set(anchored().map((element) => element.dataset.anchor));
    const missing = pageRows(id).filter((row) => !row.under && !shown.has(row.id)).map((row) => row.id);
    expect(missing, `page "${id}" registers rows it shows no element for`).toEqual([]);
  });

  it.each(indexedPages())("page %s gives every labelled row an anchor", async (id) => {
    await renderPage(id);

    for (const row of labelledRows()) {
      expect(row.dataset.anchor, `page "${id}" shows the row "${shownTitle(row)}" without an anchor`).toBeTruthy();
    }
  });

  it.each(indexedPages())("page %s names an existing row in every `under`", (id) => {
    const ids = new Set(pageRows(id).map((row) => row.id));
    for (const entry of pageRows(id).filter((row) => row.under)) {
      expect(ids.has(entry.under!), `page "${id}", row "${entry.id}": under "${entry.under}" is not a row of the page`).toBe(true);
    }
  });
});
