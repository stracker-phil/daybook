import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type JournalGroupView } from "../../api";
import { JournalForm } from "./JournalForm";

const mocked = vi.mocked(api, true);

const evening: JournalGroupView = {
  title: "Evening",
  questions: [{ question: "Highlight", hint: "", kind: "text", answer: { items: [], tasks: [], text: "" }, answered: false }],
  answered: 0,
  total: 1,
  note: "",
};

describe("JournalForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.journalSave.mockResolvedValue(undefined);
  });

  it("saves a typed answer when the form goes away before the delay is over", async () => {
    const form = render(<JournalForm group={evening} onError={() => {}} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Highlight" }), "A long walk");
    expect(mocked.journalSave).not.toHaveBeenCalled();
    form.unmount();
    await waitFor(() => expect(mocked.journalSave).toHaveBeenLastCalledWith("Evening", {
      answers: { Highlight: { items: [], tasks: [], text: "A long walk" } },
      note: "",
    }));
  });
});
