import { Toasts } from "@burrow/ui";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));

import { toastError, toastUnexpected } from "./toast";

describe("Toasts", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("toastError", () => {
    it("shows the message as an alert", async () => {
      render(<Toasts />);
      act(() => toastError("Could not save the note"));
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not save the note");
    });
  });

  describe("toastUnexpected", () => {
    it("shows the message of a backend error", async () => {
      render(<Toasts />);
      act(() => toastUnexpected({ kind: "io", message: "Disk full", code: null }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/Something went wrong.*Disk full/);
    });

    it("shows a plain text as it is", async () => {
      render(<Toasts />);
      act(() => toastUnexpected("Script error"));
      expect(await screen.findByRole("alert")).toHaveTextContent(/Something went wrong.*Script error/);
    });
  });
});
