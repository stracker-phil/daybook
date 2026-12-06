import { toast } from "@burrow/ui";
import { toastError } from "./toast";

/** Copies `text` and confirms with a toast ("Copied {what}"), or reports that the clipboard failed. */
export async function copyText(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast("success", `Copied ${what}`);
  } catch {
    toastError("Clipboard is not available");
  }
}
