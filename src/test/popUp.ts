/** Driving a `PopUpButton` the way the owner does: open it by its name, read or pick a choice from its menu. */
import { createElement } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach } from "vitest";
import { MenuHost } from "../components/menu";

let hostShown = false;
afterEach(() => {
  hostShown = false;
});

/** The menu shows only where a `MenuHost` is; pages under test render without one. */
function showMenus() {
  if (hostShown) return;
  render(createElement(MenuHost));
  hostShown = true;
}

export const popUp = (name: string) => screen.getByRole("button", { name });
export const queryPopUp = (name: string) => screen.queryByRole("button", { name });

/** The choice the pop-up shows. */
export const popUpValue = (name: string) => popUp(name).textContent ?? "";

/** Every choice of `button`'s menu, in order; the menu closes again. */
export async function optionsOf(button: HTMLElement): Promise<string[]> {
  showMenus();
  await userEvent.click(button);
  const texts = screen.getAllByRole("menuitemradio").map((item) => item.textContent ?? "");
  await userEvent.keyboard("{Escape}");
  return texts;
}

/** Opens `button`'s menu and picks the choice labelled `label`. */
export async function chooseOn(button: HTMLElement, label: string) {
  showMenus();
  await userEvent.click(button);
  await userEvent.click(screen.getByRole("menuitemradio", { name: label }));
}

export const popUpOptions = (name: string, root: HTMLElement = document.body) => optionsOf(within(root).getByRole("button", { name }));

export const choose = (name: string, label: string, root: HTMLElement = document.body) => chooseOn(within(root).getByRole("button", { name }), label);
