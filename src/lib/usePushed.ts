import { unlisten } from "@burrow/ui";
import { useEffect, useState } from "react";

/** A value Rust pushes: read once when the page loads, then followed through its event. */
export function usePushed<T>(load: () => Promise<T>, subscribe: (handler: (payload: T) => void) => Promise<() => void>, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    let current = true;
    void load().then((v) => current && setValue(v), () => {});
    const subscription = subscribe(setValue);
    return () => {
      current = false;
      unlisten(subscription);
    };
  }, [load, subscribe]);
  return value;
}
