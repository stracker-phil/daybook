import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type LinkItem, type QuickAccess } from "../../api";
import { createApiMock, events } from "../../test/apiMock";
import { linkEdit, linkItem, quickAccess, quickLink } from "../../test/links";
import { hintKeys } from "../../test/panelHints";
import { settings } from "../../test/settings";
import { LinksView } from "./LinksView";

const mocked = vi.mocked(api, true);

const BOARD = linkItem("Board", 0);
const WIKI = linkItem("Wiki", 1);
const DOCS = linkItem("Docs", 2);

const META_N = "{Meta>}n{/Meta}";
const META_E = "{Meta>}e{/Meta}";
const META_ENTER = "{Meta>}{Enter}{/Meta}";
const META_BACKSPACE = "{Meta>}{Backspace}{/Meta}";
const META_Z = "{Meta>}z{/Meta}";

async function renderView(now: LinkItem[], more: LinkItem[] = [], patch: Partial<QuickAccess> = {}) {
  mocked.linksView.mockResolvedValue(quickAccess(now, more, patch));
  render(<LinksView />);
  await screen.findByRole("listbox", { name: "Links" });
  if (now.length + more.length > 0) await screen.findAllByRole("option");
}

const input = () => screen.getByRole("textbox", { name: "Link" });
const field = (name: string) => screen.getByRole("textbox", { name });
const titles = () =>
  screen
    .queryAllByRole("option")
    .map((o) => o.querySelector(".grow-text")?.textContent)
    .filter((title) => !title?.startsWith("Add link"));
const rowTexts = () => screen.getAllByRole("option").map((o) => o.textContent);
const selected = () => screen.getAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true")?.textContent;

describe("LinksView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(api, createApiMock());
  });

  it("lists the links that show now and the other links under their headings, numbering the rows", async () => {
    await renderView([BOARD], [WIKI, DOCS]);
    expect(await screen.findByText("Now")).toBeInTheDocument();
    expect(screen.getByText("More links")).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["⌘1Board", "⌘2Wiki", "⌘3Docs"]);
    expect(hintKeys("Link")).toEqual(["↑", "↓"]);
    expect(hintKeys("Open")).toEqual(["↵"]);
    expect(hintKeys("Edit")).toEqual(["⌘", "E"]);
    expect(hintKeys("New Link")).toEqual(["⌘", "N"]);
    expect(hintKeys("Close")).toEqual(["esc"]);
  });

  it("numbers only the first nine rows", async () => {
    const many = Array.from({ length: 10 }, (_, i) => linkItem(`Link${i + 1}`, i));
    await renderView(many, []);
    const options = await screen.findAllByRole("option");
    expect(options[8]).toHaveTextContent("⌘9Link9");
    expect(options[9]).toHaveTextContent(/^Link10$/);
  });

  it("opens the selected row's command with Enter", async () => {
    await renderView([BOARD], [WIKI]);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(mocked.runCommand).toHaveBeenCalledWith("link:Wiki");
  });

  describe("selection", () => {
    it("wraps with the arrow keys", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard("{ArrowUp}");
      expect(selected()).toBe("⌘2Wiki");
      await userEvent.keyboard("{ArrowDown}");
      expect(selected()).toBe("⌘1Board");
    });

    it("jumps to the last row with PageDown and End, and to the first with Home", async () => {
      await renderView([BOARD, WIKI], [DOCS]);
      await userEvent.keyboard("{PageDown}");
      expect(selected()).toBe("⌘3Docs");
      await userEvent.keyboard("{Home}");
      expect(selected()).toBe("⌘1Board");
      await userEvent.keyboard("{End}");
      expect(selected()).toBe("⌘3Docs");
    });

    it("opens the selected row once while Enter is held", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard("{ArrowDown}");
      fireEvent.keyDown(input(), { key: "Enter" });
      fireEvent.keyDown(input(), { key: "Enter", repeat: true });
      expect(mocked.runCommand.mock.calls).toEqual([["link:Wiki"]]);
    });

    it("selects an unselected row on click and opens it on the next click", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.click(await screen.findByRole("option", { name: /Wiki/ }));
      expect(selected()).toBe("⌘2Wiki");
      expect(mocked.runCommand).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("option", { name: /Wiki/ }));
      expect(mocked.runCommand).toHaveBeenCalledWith("link:Wiki");
    });
  });

  describe("filtering", () => {
    it("keeps the rows whose title has every typed word and selects the first again", async () => {
      await renderView([linkItem("Team Board", 0)], [linkItem("Team Wiki", 1), linkItem("Docs Board", 2)]);
      await userEvent.keyboard("{ArrowDown}");
      await userEvent.type(input(), "board team");
      expect(titles()).toEqual(["Team Board"]);
      expect(selected()).toBe("⌘1Team Board");
    });

    it("lists no row but the offer to add the text when nothing matches", async () => {
      await renderView([BOARD], []);
      await userEvent.type(input(), "zzz");
      expect(titles()).toEqual([]);
      expect(screen.getByRole("option", { name: "Add link “zzz”" })).toBeInTheDocument();
    });
  });

  describe("rule summaries", () => {
    const standup = linkItem("Standup", 3, { contexts: ["work"], projects: ["Oscorp"], days: [5, 1] });

    it("shows the rules of a link after its title", async () => {
      await renderView([standup], [BOARD]);
      expect(await screen.findByText("Work | Oscorp | Mo, Fr")).toBeInTheDocument();
    });

    it.each(["oscorp", "work", "fr"])("lets the typed word %s find the link by its rules", async (word) => {
      await renderView([standup], [BOARD]);
      await screen.findByText("Work | Oscorp | Mo, Fr");
      await userEvent.type(input(), word);
      expect(titles()).toEqual(["Standup"]);
    });
  });

  it("explains how to add links when there are none", async () => {
    await renderView([], []);
    expect(await screen.findByText("No links yet. Paste a URL, or press ⌘N.")).toBeInTheDocument();
  });

  describe("⌘ plus a digit", () => {
    it("opens that row", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard("{Meta>}2{/Meta}");
      expect(mocked.runCommand).toHaveBeenCalledWith("link:Wiki");
    });

    it("does nothing past the last row", async () => {
      await renderView([BOARD], []);
      await userEvent.keyboard("{Meta>}2{/Meta}");
      expect(mocked.runCommand).not.toHaveBeenCalled();
    });

    it.each(["Control", "Alt"])("is ignored together with %s", async (modifier) => {
      await renderView([BOARD], []);
      await userEvent.keyboard(`{${modifier}>}{Meta>}1{/Meta}{/${modifier}}`);
      expect(mocked.runCommand).not.toHaveBeenCalled();
    });
  });

  describe("adding what was typed", () => {
    it("offers to add the typed name last, and Enter on it opens the form with that title", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.type(input(), "w");
      expect(screen.getAllByRole("option").at(-1)).toHaveTextContent("Add link “w”");
      await userEvent.keyboard("{ArrowDown}{Enter}");
      expect(await screen.findByText("New link")).toBeInTheDocument();
      expect(field("Title")).toHaveValue("w");
      expect(field("URL")).toHaveValue("");
      expect(field("URL")).toHaveFocus();
    });

    it("offers to add a typed URL under the title found for it and opens the form with that URL", async () => {
      mocked.linksCheck.mockResolvedValue({ target: "https://example.com/handbook", problem: null, title: "Handbook", url: true, existing: null });
      await renderView([BOARD]);
      await userEvent.type(input(), "https://example.com/handbook");
      await userEvent.click(await screen.findByRole("option", { name: "Add link “Handbook”" }));
      expect(await screen.findByText("New link")).toBeInTheDocument();
      expect(field("URL")).toHaveValue("https://example.com/handbook");
      expect(field("Title")).toHaveValue("");
      expect(field("Title")).toHaveFocus();
    });

    it("saves a typed name as the title of the new link", async () => {
      const handbook = linkItem("Handbook", 1);
      mocked.linksAdd.mockResolvedValue(linkEdit(quickAccess([BOARD, handbook]), 1));
      await renderView([BOARD]);
      await userEvent.type(input(), "Handbook");
      await userEvent.keyboard("{Enter}");
      await screen.findByText("New link");
      await userEvent.keyboard("https://example.com/handbook");
      await userEvent.keyboard(META_ENTER);
      expect(await screen.findByText("Saved")).toBeInTheDocument();
      expect(mocked.linksAdd).toHaveBeenCalledWith(quickLink({ title: "Handbook", target: "https://example.com/handbook" }));
      expect(input()).toHaveValue("");
      expect(selected()).toBe("⌘2Handbook");
    });

    it("labels the ↵ hint Add while the add row is selected and Open otherwise", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.type(input(), "w");
      expect(hintKeys("Open")).toEqual(["↵"]);
      expect(hintKeys("Add")).toBeNull();
      await userEvent.keyboard("{ArrowDown}");
      expect(hintKeys("Add")).toEqual(["↵"]);
      expect(hintKeys("Open")).toBeNull();
    });

    it("offers no add row when the text is the exact title of a link, whatever its case", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.type(input(), "wiki");
      expect(titles()).toEqual(["Wiki"]);
      expect(screen.queryByRole("option", { name: /Add link/ })).not.toBeInTheDocument();
    });

    it("selects the link that already has a typed URL, showing it though the words don't match, and offers no add row", async () => {
      mocked.linksCheck.mockResolvedValue({ target: WIKI.target, problem: null, title: "Wiki", url: true, existing: 1 });
      await renderView([BOARD], [WIKI]);
      await userEvent.type(input(), WIKI.target);
      expect(await screen.findByRole("option", { name: /Wiki/ })).toHaveAttribute("aria-selected", "true");
      expect(titles()).toEqual(["Wiki"]);
      expect(screen.queryByRole("option", { name: /Add link/ })).not.toBeInTheDocument();
      await userEvent.keyboard("{Enter}");
      expect(mocked.runCommand).toHaveBeenCalledWith("link:Wiki");
    });
  });

  describe("opening the form", () => {
    it("opens an empty form for a new link with ⌘N", async () => {
      await renderView([BOARD]);
      await userEvent.keyboard(META_N);
      expect(screen.getByText("New link")).toBeInTheDocument();
      expect(field("URL")).toHaveValue("");
      expect(field("URL")).toHaveFocus();
    });

    it("opens the selected link in the form with ⌘E", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard(`{ArrowDown}${META_E}`);
      expect(screen.getByText("Edit link")).toBeInTheDocument();
      expect(field("URL")).toHaveValue(WIKI.target);
      expect(field("Title")).toHaveValue("Wiki");
    });

    it("does nothing on ⌘E when there is no link to edit", async () => {
      await renderView([], []);
      await screen.findByText("No links yet. Paste a URL, or press ⌘N.");
      await userEvent.keyboard(META_E);
      expect(screen.queryByText("Edit link")).not.toBeInTheDocument();
      expect(input()).toBeInTheDocument();
    });

    it("opens the form of the row whose pencil is clicked, without selecting or opening the row", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.click(screen.getByRole("button", { name: "Edit Wiki" }));
      expect(screen.getByText("Edit link")).toBeInTheDocument();
      expect(field("Title")).toHaveValue("Wiki");
      expect(mocked.runCommand).not.toHaveBeenCalled();
    });

    it("opens the selected link's form with the Edit footer button", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard("{ArrowDown}");
      await userEvent.click(screen.getByRole("button", { name: "Edit" }));
      expect(field("Title")).toHaveValue("Wiki");
    });

    it("disables the Edit footer button while there is no link to edit", async () => {
      await renderView([], []);
      await screen.findByText("No links yet. Paste a URL, or press ⌘N.");
      expect(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
    });

    it("opens an empty form with the New Link footer button", async () => {
      await renderView([BOARD]);
      await userEvent.click(screen.getByRole("button", { name: "New Link" }));
      expect(screen.getByText("New link")).toBeInTheDocument();
    });

    it("opens the form for a new link when the view is asked to add", async () => {
      render(<LinksView adding />);
      expect(await screen.findByText("New link")).toBeInTheDocument();
      expect(field("URL")).toHaveFocus();
    });
  });

  describe("saving", () => {
    it("replaces the link with the edited one, and the list returns showing the saved row selected", async () => {
      mocked.linksReplace.mockResolvedValue(linkEdit(quickAccess([linkItem("Board Two", 0)]), 0));
      await renderView([BOARD]);
      await userEvent.keyboard(META_E);
      await userEvent.type(field("Title"), " Two");
      await userEvent.keyboard(META_ENTER);
      expect(await screen.findByText("Saved")).toBeInTheDocument();
      expect(mocked.linksReplace).toHaveBeenCalledWith(0, BOARD.link, { ...BOARD.link, title: "Board Two" });
      expect(screen.getByRole("option", { name: /Board Two/ })).toHaveAttribute("aria-selected", "true");
    });

    it("keeps the typed words after an edit", async () => {
      mocked.linksReplace.mockResolvedValue(linkEdit(quickAccess([BOARD, linkItem("Wiki Two", 1)]), 1));
      await renderView([BOARD, WIKI]);
      await userEvent.type(input(), "wiki");
      await userEvent.keyboard(META_E);
      await userEvent.type(field("Title"), " Two");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved");
      expect(input()).toHaveValue("wiki");
      expect(selected()).toBe("⌘1Wiki Two");
    });

    it("adds a link with the typed URL and selects it in the list", async () => {
      const added = linkItem("Handbook", 1);
      mocked.linksAdd.mockResolvedValue(linkEdit(quickAccess([BOARD, added]), 1));
      await renderView([BOARD]);
      await userEvent.keyboard(META_N);
      await userEvent.keyboard("https://example.com/handbook");
      await userEvent.keyboard(META_ENTER);
      expect(await screen.findByText("Saved")).toBeInTheDocument();
      expect(mocked.linksAdd).toHaveBeenCalledWith(quickLink({ target: "https://example.com/handbook" }));
      expect(selected()).toBe("⌘2Handbook");
    });

    it("says the link shows under More now when the saved link is not among those that show now", async () => {
      mocked.linksReplace.mockResolvedValue(linkEdit(quickAccess([], [BOARD]), 0));
      await renderView([BOARD]);
      await userEvent.keyboard(META_E);
      await userEvent.keyboard(META_ENTER);
      expect(await screen.findByText("Saved · shows under More now")).toBeInTheDocument();
    });

    it.each([
      ["its message", { kind: "io", message: "Disk full" }, "Disk full"],
      ["the message of the field it is about", { kind: "invalidInput", message: "Invalid link", field: { path: "target", message: "Not a valid URL" } }, "Not a valid URL"],
    ])("shows %s when the edit is refused, and keeps the form with what was typed", async (_, failure, shown) => {
      mocked.linksReplace.mockRejectedValue(failure);
      await renderView([BOARD]);
      await userEvent.keyboard(META_E);
      await userEvent.type(field("Title"), " Two");
      await userEvent.keyboard(META_ENTER);
      expect(await screen.findByText(shown)).toBeInTheDocument();
      expect(field("Title")).toHaveValue("Board Two");
      expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    });
  });

  describe("leaving the form", () => {
    it("returns to the list with the typed words and the selection it left", async () => {
      await renderView([BOARD, linkItem("Boards", 1)], [DOCS]);
      await userEvent.type(input(), "o");
      await userEvent.keyboard("{ArrowDown}");
      expect(selected()).toBe("⌘2Boards");
      await userEvent.keyboard(META_E);
      await userEvent.keyboard("{Escape}");
      expect(input()).toHaveValue("o");
      expect(selected()).toBe("⌘2Boards");
    });

    it("closes an untouched form with one Escape", async () => {
      await renderView([BOARD]);
      await userEvent.keyboard(META_N);
      await userEvent.keyboard("{Escape}");
      expect(input()).toBeInTheDocument();
      expect(screen.queryByText("New link")).not.toBeInTheDocument();
    });

    it("warns on the first Escape over unsaved changes and discards them on the second", async () => {
      await renderView([BOARD]);
      await userEvent.keyboard(META_E);
      await userEvent.type(field("Title"), " Two");
      await userEvent.keyboard("{Escape}");
      expect(screen.getByText("Discard changes? esc again")).toBeInTheDocument();
      expect(field("Title")).toHaveValue("Board Two");
      await userEvent.keyboard("{Escape}");
      expect(await screen.findByRole("option", { name: /Board/ })).toBeInTheDocument();
      expect(mocked.linksReplace).not.toHaveBeenCalled();
    });
  });

  describe("keeping the overlay open", () => {
    it("is on while the form shows and off again after it closes", async () => {
      await renderView([BOARD]);
      await userEvent.keyboard(META_N);
      expect(mocked.panelKeepOpen).toHaveBeenLastCalledWith(true);
      await userEvent.keyboard("{Escape}");
      expect(mocked.panelKeepOpen).toHaveBeenLastCalledWith(false);
    });
  });

  describe("removing", () => {
    beforeEach(() => mocked.linksRemove.mockResolvedValue(linkEdit(quickAccess([], [WIKI]), null)));

    it("removes the link with ⌘⌫ outside a text field and offers Undo in the list", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard(META_E);
      screen.getByRole("button", { name: "Always" }).focus();
      await userEvent.keyboard(META_BACKSPACE);
      expect(await screen.findByText(/Removed “Board”/)).toBeInTheDocument();
      expect(mocked.linksRemove).toHaveBeenCalledWith(0, BOARD.link);
      expect(titles()).toEqual(["Wiki"]);
      expect(hintKeys("Undo")).toEqual(["⌘", "Z"]);
    });

    it("shows the Undo hint in place of the Link hint, and the status names only the removed link", async () => {
      await renderView([BOARD], [WIKI]);
      expect(hintKeys("Undo")).toBeNull();
      await userEvent.keyboard(META_E);
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(await screen.findByText("Removed “Board”")).toBeInTheDocument();
      expect(hintKeys("Link")).toBeNull();
      expect(hintKeys("Undo")).toEqual(["⌘", "Z"]);
    });

    it("clears the typed words so the list shows every remaining link", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.type(input(), "board");
      await userEvent.keyboard(META_E);
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      await screen.findByText("Removed “Board”");
      expect(input()).toHaveValue("");
      expect(titles()).toEqual(["Wiki"]);
    });

    it("keeps ⌘⌫ for the text while a text field has the keyboard", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard(META_E);
      await userEvent.keyboard(META_BACKSPACE);
      expect(field("Title")).toBeInTheDocument();
      expect(mocked.linksRemove).not.toHaveBeenCalled();
    });

    it("removes the link with the Remove footer button", async () => {
      await renderView([BOARD], [WIKI]);
      await userEvent.keyboard(META_E);
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(await screen.findByText(/Removed “Board”/)).toBeInTheDocument();
      expect(mocked.linksRemove).toHaveBeenCalledWith(0, BOARD.link);
    });

    describe("undoing", () => {
      beforeEach(() => mocked.linksRestore.mockResolvedValue(linkEdit(quickAccess([BOARD], [WIKI]), 0)));

      async function removeBoard() {
        await renderView([BOARD], [WIKI]);
        await userEvent.keyboard(META_E);
        await userEvent.click(screen.getByRole("button", { name: "Remove" }));
        await screen.findByText(/Removed “Board”/);
      }

      it("restores the link at its place and selects it with the Undo hint button", async () => {
        await removeBoard();
        await userEvent.click(screen.getByRole("button", { name: "Undo" }));
        expect(await screen.findByRole("option", { name: /Board/ })).toHaveAttribute("aria-selected", "true");
        expect(mocked.linksRestore).toHaveBeenCalledWith(0, BOARD.link);
        expect(screen.queryByText(/Removed/)).not.toBeInTheDocument();
      });

      it("restores the link with ⌘Z", async () => {
        await removeBoard();
        await userEvent.keyboard(META_Z);
        expect(await screen.findByRole("option", { name: /Board/ })).toBeInTheDocument();
        expect(mocked.linksRestore).toHaveBeenCalledWith(0, BOARD.link);
      });

      it("leaves ⌘Z alone while words are typed", async () => {
        await removeBoard();
        await userEvent.type(input(), "w");
        await userEvent.keyboard(META_Z);
        expect(mocked.linksRestore).not.toHaveBeenCalled();
        expect(screen.getByText(/Removed “Board”/)).toBeInTheDocument();
      });
    });
  });

  describe("moving", () => {
    const swapped = quickAccess([linkItem("Wiki", 0), linkItem("Board", 1)]);

    it("moves the selected link down with ⌥↓ and keeps it selected at its new place", async () => {
      mocked.linksMove.mockResolvedValue(linkEdit(swapped, 1));
      await renderView([BOARD, WIKI]);
      await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
      await waitFor(() => expect(rowTexts()).toEqual(["⌘1Wiki", "⌘2Board"]));
      expect(mocked.linksMove).toHaveBeenCalledWith(0, BOARD.link, 1);
      expect(selected()).toBe("⌘2Board");
    });

    it("moves the selected link up with ⌥↑", async () => {
      mocked.linksMove.mockResolvedValue(linkEdit(swapped, 0));
      await renderView([BOARD, WIKI]);
      await userEvent.keyboard("{ArrowDown}{Alt>}{ArrowUp}{/Alt}");
      await waitFor(() => expect(rowTexts()).toEqual(["⌘1Wiki", "⌘2Board"]));
      expect(mocked.linksMove).toHaveBeenCalledWith(1, WIKI.link, -1);
      expect(selected()).toBe("⌘1Wiki");
    });

    it("moves nothing while words are typed, and the selection stays", async () => {
      await renderView([BOARD, WIKI, DOCS]);
      await userEvent.type(input(), "o");
      await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
      expect(mocked.linksMove).not.toHaveBeenCalled();
      expect(selected()).toBe("⌘1Board");
    });

    it("shows the message when the move fails", async () => {
      mocked.linksMove.mockRejectedValue({ kind: "io", message: "Settings are read-only" });
      await renderView([BOARD, WIKI]);
      await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
      expect(await screen.findByText("Settings are read-only")).toBeInTheDocument();
      expect(titles()).toEqual(["Board", "Wiki"]);
    });
  });

  it("reads the list again when the settings change", async () => {
    await renderView([BOARD]);
    mocked.linksView.mockResolvedValue(quickAccess([BOARD, WIKI]));
    events.emit("settings_changed", settings());
    expect(await screen.findByRole("option", { name: /Wiki/ })).toBeInTheDocument();
  });

  describe("errors", () => {
    it("shows the message of a failed command in the footer while the hints stay", async () => {
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "Cannot open", code: null });
      await renderView([BOARD], []);
      await userEvent.keyboard("{Enter}");
      expect(await screen.findByText("Cannot open")).toBeInTheDocument();
      expect(hintKeys("Open")).toEqual(["↵"]);
      expect(hintKeys("Close")).toEqual(["esc"]);
    });

    it("shows the message of a failed load in the footer", async () => {
      mocked.linksView.mockRejectedValue({ kind: "io", message: "Settings unreadable", code: null });
      render(<LinksView />);
      expect(await screen.findByText("Settings unreadable")).toBeInTheDocument();
    });
  });
});
