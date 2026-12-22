import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../../test/apiMock")).createApiMock() }));

import { api } from "../../../api";
import { createApiMock } from "../../../test/apiMock";
import { linkEdit, linkItem, quickAccess, quickLink } from "../../../test/links";
import { searchResponse, searchResult } from "../../../test/search";
import { settings } from "../../../test/settings";
import { LinkForm } from "./LinkForm";

const mocked = vi.mocked(api, true);

const META_ENTER = "{Meta>}{Enter}{/Meta}";
const TARGET = "https://example.com/board";
const SAVED = linkEdit(quickAccess([]), 0);

async function renderForm(props: Partial<ComponentProps<typeof LinkForm>> = {}) {
  const callbacks = { onSaved: vi.fn(), onRemoved: vi.fn(), onCancel: vi.fn() };
  render(<LinkForm item={null} seed={{}} current={{ context: null, project: null }} {...callbacks} {...props} />);
  // The settings arrive after the first render.
  await act(async () => {});
  return callbacks;
}

const group = (name: string) => screen.getByRole("group", { name });
const choice = (name: string) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByRole("textbox", { name });
const pressed = (name: string) => choice(name).getAttribute("aria-pressed") === "true";
const saveButton = () => screen.getByRole("button", { name: "Save" });

describe("LinkForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(api, createApiMock());
    mocked.linksAdd.mockResolvedValue(SAVED);
    mocked.linksReplace.mockResolvedValue(SAVED);
  });

  describe("Show", () => {
    it("offers Always, When… and Only under More, a new link starting on Always", async () => {
      await renderForm();
      expect(within(group("Show")).getAllByRole("button").map((b) => b.textContent)).toEqual(["Always", "When…", "Only under More"]);
      expect(pressed("Always")).toBe(true);
      expect(pressed("When…")).toBe(false);
    });

    it("presses the mode that was picked", async () => {
      await renderForm();
      await userEvent.click(choice("Only under More"));
      expect(pressed("Only under More")).toBe(true);
      expect(pressed("Always")).toBe(false);
    });

    it.each([
      ["a link with rules", quickLink({ target: TARGET, days: [1] }), "When…"],
      ["an unpinned link", quickLink({ target: TARGET, pinned: false }), "Only under More"],
      ["a pinned link", quickLink({ target: TARGET }), "Always"],
    ])("starts %s on %s", async (_, link, mode) => {
      await renderForm({ item: { ...linkItem("Board", 0), link } });
      expect(pressed(mode)).toBe(true);
    });

    it("shows the rules only under When…", async () => {
      await renderForm();
      expect(screen.queryByRole("group", { name: "Days" })).not.toBeInTheDocument();
      await userEvent.click(choice("When…"));
      for (const name of ["Context", "Project", "Days", "Time"]) expect(group(name)).toBeInTheDocument();
      expect(field("Meeting")).toBeInTheDocument();
      await userEvent.click(choice("Always"));
      expect(screen.queryByRole("group", { name: "Days" })).not.toBeInTheDocument();
    });

    it("leaves out the Context and Project rows when there is only one context and no project", async () => {
      mocked.getSettings.mockResolvedValue(settings({ contexts: settings().contexts.slice(0, 1), projects: [] }));
      await renderForm({ item: { ...linkItem("Board", 0), link: quickLink({ target: TARGET, days: [1] }) } });
      expect(group("Days")).toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Context" })).not.toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Project" })).not.toBeInTheDocument();
    });

    it("starts When… with the current context and project pressed", async () => {
      await renderForm({ seed: { target: TARGET }, current: { context: "work", project: "oscorp" } });
      await userEvent.click(choice("When…"));
      const context = within(group("Context"));
      const project = within(group("Project"));
      expect(context.getByRole("button", { name: "Work" })).toHaveAttribute("aria-pressed", "true");
      expect(context.getByRole("button", { name: "Private" })).toHaveAttribute("aria-pressed", "false");
      expect(project.getByRole("button", { name: "Oscorp" })).toHaveAttribute("aria-pressed", "true");
      expect(project.getByRole("button", { name: "Internal" })).toHaveAttribute("aria-pressed", "false");
    });

    it("toggles each day on and off independently of the others", async () => {
      await renderForm({ seed: { target: TARGET } });
      await userEvent.click(choice("When…"));
      const days = within(group("Days"));
      await userEvent.click(days.getByRole("button", { name: "Mo" }));
      await userEvent.click(days.getByRole("button", { name: "Fr" }));
      expect(days.getByRole("button", { name: "Mo" })).toHaveAttribute("aria-pressed", "true");
      expect(days.getByRole("button", { name: "Fr" })).toHaveAttribute("aria-pressed", "true");
      await userEvent.click(days.getByRole("button", { name: "Mo" }));
      expect(days.getByRole("button", { name: "Mo" })).toHaveAttribute("aria-pressed", "false");
      expect(days.getByRole("button", { name: "Fr" })).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("what blocks saving", () => {
    it("asks to pick at least one rule under When… and lets Save through once one is picked", async () => {
      await renderForm({ seed: { target: TARGET } });
      await userEvent.click(choice("When…"));
      expect(screen.getByText("Pick at least one rule")).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();
      await userEvent.click(within(group("Days")).getByRole("button", { name: "Mo" }));
      expect(screen.queryByText("Pick at least one rule")).not.toBeInTheDocument();
      expect(saveButton()).toBeEnabled();
    });

    it("asks for a target before it saves anything", async () => {
      await renderForm();
      expect(saveButton()).toBeDisabled();
      await userEvent.keyboard(META_ENTER);
      expect(await screen.findByText("Enter a URL or a vault path")).toBeInTheDocument();
      expect(mocked.linksAdd).not.toHaveBeenCalled();
    });

    it("keeps the time fields off until Between, then asks for an end after the start", async () => {
      await renderForm({ seed: { target: TARGET } });
      await userEvent.click(choice("When…"));
      await userEvent.click(within(group("Days")).getByRole("button", { name: "Mo" }));
      expect(screen.getByLabelText("Shows until")).toBeDisabled();
      await userEvent.click(choice("Between"));
      fireEvent.change(screen.getByLabelText("Shows until"), { target: { value: "08:00" } });
      expect(screen.getByText("The time has to end after it starts")).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Shows until"), { target: { value: "12:00" } });
      expect(screen.queryByText("The time has to end after it starts")).not.toBeInTheDocument();
      expect(saveButton()).toBeEnabled();
    });

    it("shows the problem the check finds with the target and disables Save", async () => {
      mocked.linksCheck.mockResolvedValue({ target: null, problem: "No such file in the vault", title: "", url: false, existing: null });
      await renderForm({ seed: { target: "nope.md" } });
      expect(await screen.findByText("No such file in the vault")).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();
      await userEvent.keyboard(META_ENTER);
      expect(mocked.linksAdd).not.toHaveBeenCalled();
    });
  });

  describe("the meeting rule", () => {
    it("keeps the meeting window and the minutes off without a meeting", async () => {
      await renderForm({ seed: { target: TARGET } });
      await userEvent.click(choice("When…"));
      for (const name of ["Until the meeting ends", "During the meeting", "Before and during it"]) expect(choice(name)).toBeDisabled();
      expect(screen.getByRole("spinbutton", { name: "Minutes before" })).toBeDisabled();
    });

    it("turns the window on with a meeting, and the minutes on only for Before and during it", async () => {
      await renderForm({ seed: { target: TARGET } });
      await userEvent.click(choice("When…"));
      await userEvent.type(field("Meeting"), "Weekly");
      expect(choice("Before and during it")).toBeEnabled();
      expect(pressed("Until the meeting ends")).toBe(true);
      expect(screen.getByRole("spinbutton", { name: "Minutes before" })).toBeDisabled();
      await userEvent.click(choice("Before and during it"));
      expect(screen.getByRole("spinbutton", { name: "Minutes before" })).toBeEnabled();
    });

    it("saves the meeting, its window and the minutes before", async () => {
      await renderForm({ seed: { target: TARGET } });
      await userEvent.click(choice("When…"));
      await userEvent.type(field("Meeting"), "Weekly");
      await userEvent.click(choice("Before and during it"));
      const minutes = screen.getByRole("spinbutton", { name: "Minutes before" });
      await userEvent.clear(minutes);
      await userEvent.type(minutes, "10");
      await userEvent.keyboard(META_ENTER);
      await waitFor(() => expect(mocked.linksAdd).toHaveBeenCalledWith(quickLink({ target: TARGET, event: "Weekly", eventWindow: "before", leadMinutes: 10 })));
    });
  });

  describe("saving", () => {
    it.each(["URL", "Title"])("saves with Enter in the %s field", async (name) => {
      const { onSaved } = await renderForm({ seed: { target: TARGET } });
      await userEvent.click(field(name));
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SAVED));
      expect(mocked.linksAdd).toHaveBeenCalledWith(quickLink({ target: TARGET }));
    });

    it("does not save with Enter in the Meeting field", async () => {
      await renderForm({ seed: { target: TARGET } });
      await userEvent.click(choice("When…"));
      await userEvent.click(within(group("Days")).getByRole("button", { name: "Mo" }));
      await userEvent.click(field("Meeting"));
      await userEvent.keyboard("{Enter}");
      expect(mocked.linksAdd).not.toHaveBeenCalled();
    });

    it("saves with ⌘↵ wherever the keyboard is", async () => {
      const { onSaved } = await renderForm({ seed: { target: TARGET } });
      choice("Always").focus();
      await userEvent.keyboard(META_ENTER);
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SAVED));
    });

    it("saves once for a held ⌘↵", async () => {
      const { onSaved } = await renderForm({ seed: { target: TARGET } });
      const held = { key: "Enter", metaKey: true };
      fireEvent.keyDown(choice("Always"), held);
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SAVED));
      fireEvent.keyDown(choice("Always"), { ...held, repeat: true });
      expect(mocked.linksAdd.mock.calls).toHaveLength(1);
    });

    it("saves with the Save button", async () => {
      const { onSaved } = await renderForm({ seed: { target: TARGET } });
      await userEvent.click(saveButton());
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SAVED));
    });

    it("replaces the edited link with the changed one", async () => {
      const item = linkItem("Board", 4);
      const { onSaved } = await renderForm({ item });
      await userEvent.type(field("Title"), " Two");
      await userEvent.click(saveButton());
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SAVED));
      expect(mocked.linksReplace).toHaveBeenCalledWith(4, item.link, { ...item.link, title: "Board Two" });
    });
  });

  describe("removing", () => {
    it("offers Remove for an existing link only", async () => {
      await renderForm();
      expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    });

    it("removes the link and hands over the link with the new lists", async () => {
      const item = linkItem("Board", 4);
      const removed = linkEdit(quickAccess([]), null);
      mocked.linksRemove.mockResolvedValue(removed);
      const { onRemoved } = await renderForm({ item });
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      await waitFor(() => expect(onRemoved).toHaveBeenCalledWith(removed, item));
      expect(mocked.linksRemove).toHaveBeenCalledWith(4, item.link);
    });
  });

  describe("removing with ⌘⌫", () => {
    it("removes once for a held key outside a text field", async () => {
      mocked.linksRemove.mockResolvedValue(linkEdit(quickAccess([]), null));
      const item = linkItem("Board", 4);
      const { onRemoved } = await renderForm({ item });
      const held = { key: "Backspace", metaKey: true };
      fireEvent.keyDown(choice("Always"), held);
      await waitFor(() => expect(onRemoved).toHaveBeenCalled());
      fireEvent.keyDown(choice("Always"), { ...held, repeat: true });
      expect(mocked.linksRemove.mock.calls).toEqual([[4, item.link]]);
    });
  });

  describe("vault note suggestions", () => {
    const notes = [searchResult("Projects/Plan.md"), searchResult("Journal/Planning.md")];
    const list = () => screen.findByRole("listbox", { name: "Matching notes" });
    const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 250))));

    beforeEach(() => mocked.searchQuery.mockResolvedValue(searchResponse(notes)));

    it("lists the notes that match a typed non-URL", async () => {
      await renderForm();
      await userEvent.type(field("URL"), "pla");
      expect(within(await list()).getAllByRole("option").map((o) => o.textContent)).toEqual(["PlanProjects", "PlanningJournal"]);
      expect(mocked.searchQuery).toHaveBeenLastCalledWith("pla", []);
    });

    it("lists at most five notes", async () => {
      mocked.searchQuery.mockResolvedValue(searchResponse(Array.from({ length: 7 }, (_, i) => searchResult(`Notes/Note${i}.md`))));
      await renderForm();
      await userEvent.type(field("URL"), "note");
      expect(within(await list()).getAllByRole("option")).toHaveLength(5);
    });

    it("puts the highlighted note's path in URL with ↓ then Enter, without saving", async () => {
      await renderForm();
      await userEvent.type(field("URL"), "pla");
      await list();
      await userEvent.keyboard("{ArrowDown}{Enter}");
      expect(field("URL")).toHaveValue("Projects/Plan.md");
      expect(screen.queryByRole("listbox", { name: "Matching notes" })).not.toBeInTheDocument();
      expect(mocked.linksAdd).not.toHaveBeenCalled();
    });

    it("highlights the last note with PageDown and returns to the typed text with PageUp", async () => {
      await renderForm();
      await userEvent.type(field("URL"), "pla");
      const options = within(await list());
      await userEvent.keyboard("{PageDown}");
      expect(options.getByRole("option", { selected: true })).toHaveTextContent("Planning");
      await userEvent.keyboard("{PageUp}");
      expect(options.queryByRole("option", { selected: true })).not.toBeInTheDocument();
    });

    it("leaves Home and End to the caret of the URL field", async () => {
      await renderForm();
      await userEvent.type(field("URL"), "pla");
      const options = within(await list());
      await userEvent.keyboard("{ArrowDown}{End}");
      expect(options.getByRole("option", { selected: true })).toHaveTextContent("PlanProjects");
      await userEvent.keyboard("{Home}");
      expect(options.getByRole("option", { selected: true })).toHaveTextContent("PlanProjects");
    });

    it("puts the path of a clicked note in URL and closes the list", async () => {
      await renderForm();
      await userEvent.type(field("URL"), "pla");
      await userEvent.click(within(await list()).getByRole("option", { name: /Planning/ }));
      expect(field("URL")).toHaveValue("Journal/Planning.md");
      expect(screen.queryByRole("listbox", { name: "Matching notes" })).not.toBeInTheDocument();
      expect(mocked.linksAdd).not.toHaveBeenCalled();
    });

    it("saves what was typed with Enter when no note is highlighted", async () => {
      await renderForm();
      await userEvent.type(field("URL"), "pla");
      await list();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(mocked.linksAdd).toHaveBeenCalledWith(quickLink({ target: "pla" })));
    });

    it("offers none for a URL", async () => {
      mocked.linksCheck.mockResolvedValue({ target: TARGET, problem: null, title: "Board Page", url: true, existing: null });
      await renderForm();
      await userEvent.type(field("URL"), TARGET);
      await screen.findByPlaceholderText("Board Page");
      await settle();
      expect(screen.queryByRole("listbox", { name: "Matching notes" })).not.toBeInTheDocument();
    });

    it("offers none for a prefilled target until something is typed", async () => {
      await renderForm({ seed: { target: "Plan.md" } });
      await settle();
      expect(screen.queryByRole("listbox", { name: "Matching notes" })).not.toBeInTheDocument();
      await userEvent.type(field("URL"), "n");
      expect(await list()).toBeInTheDocument();
    });

    it("hides the list when the Title field is focused", async () => {
      await renderForm();
      await userEvent.type(field("URL"), "pla");
      await list();
      await userEvent.click(field("Title"));
      expect(screen.queryByRole("listbox", { name: "Matching notes" })).not.toBeInTheDocument();
    });
  });

  describe("the title", () => {
    it("suggests the title the check finds for the target", async () => {
      mocked.linksCheck.mockResolvedValue({ target: TARGET, problem: null, title: "Docs Page", url: true, existing: null });
      await renderForm({ seed: { target: TARGET } });
      expect(await screen.findByPlaceholderText("Docs Page")).toBe(field("Title"));
    });

    it("calls the title optional while the check has no suggestion", async () => {
      await renderForm({ seed: { target: TARGET } });
      expect(field("Title")).toHaveAttribute("placeholder", "Optional");
    });
  });
});
