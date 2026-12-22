import { settingsIndexProblems } from "@burrow/ui";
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

/** Pages with one card per item repeat their anchors for every item (ADR 0046). */
const CARD_PER_ITEM = new Set(["contexts", "projects", "routines", "journal"]);

const labelOf = (row: Element) => row.querySelector(".settings-row__label")?.textContent;

/** Rows with a label, outside the parts the search finds by their page only (`Unindexed`). */
const labelledRows = () =>
  [...document.querySelectorAll<HTMLElement>(".settings-row")].filter((row) => row.querySelector(".settings-row__label") && !row.closest(".settings-unindexed"));

async function renderPage(id: string) {
  resetStore({ settings: settings() });
  window.history.pushState({}, "", `/?page=${id}`);
  render(<SettingsWindow />);
  await screen.findByRole("heading", { level: 2 });
  await act(async () => {});
}

const pageRows = (id: string) => settingsPages().find((page) => page.id === id)?.rows ?? [];
const indexedPages = () => settingsPages().map((page) => page.id).filter((id) => !NOT_INDEXED.has(id));

registerCoreSettingsPages();
afterEach(() => vi.clearAllMocks());

describe("the Settings search index", () => {
  it.each(indexedPages())("page %s and its registered rows agree on every anchor, title and `under`", async (id) => {
    await renderPage(id);

    const problems = settingsIndexProblems(document.body, pageRows(id)).filter((problem) => !(CARD_PER_ITEM.has(id) && problem.endsWith("is on the page twice.")));
    expect(problems).toEqual([]);
  });

  it.each(indexedPages())("page %s gives every labelled row an anchor", async (id) => {
    await renderPage(id);

    for (const row of labelledRows()) {
      expect(row.dataset.anchor, `page "${id}" shows the row "${labelOf(row)}" without an anchor`).toBeTruthy();
    }
  });
});
