import type { Slice } from "../store";

/** The shortcut overview of the scopes that were active when it opened. */
export type Dialog = { type: "shortcuts"; scopes: string[] };

export interface UiSlice {
  dialog: Dialog | null;
  openDialog: (dialog: Dialog) => void;
  closeDialog: () => void;
}

export const uiSlice: Slice<UiSlice> = {
  create: (set) => ({
    dialog: null,

    openDialog(dialog) {
      set({ dialog });
    },

    closeDialog() {
      set({ dialog: null });
    },
  }),
};
