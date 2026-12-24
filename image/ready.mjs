// Ends once the app answers anything at all, also an error page.
import { setTimeout as sleep } from "node:timers/promises";
import { APP_URL } from "./places.mjs";

const TRY_MS = 200;

for (;;) {
  try {
    const response = await fetch(APP_URL, { redirect: "manual" });
    await response.body?.cancel();
    break;
  } catch {
    await sleep(TRY_MS);
  }
}
