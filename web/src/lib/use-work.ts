import { useCallback, useState } from "react";
import { messageOf } from "./api.ts";

/** One thing a button does: whether it is under way, and why it failed. */
export function useWork() {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (work: () => Promise<unknown>) => {
    setIsBusy(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setIsBusy(false);
    }
  }, []);

  return { isBusy, error, run };
}
