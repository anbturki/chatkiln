// Keeps the app's development server running and its output short enough to keep.
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, statSync, truncateSync } from "node:fs";
import { DEV_LOG, NEXT, PORT, STATE } from "./places.mjs";

const MAX_LOG_BYTES = 2_000_000;
const RESTART_MS = 1_000;
const MEBIBYTE = 1_048_576;
const HEAP_SHARE = 0.25;
/** Next.js would take half of the host's memory, and the container is stopped long before that. */
const heapMegabytes = Math.floor(
  (process.constrainedMemory() * HEAP_SHARE) / MEBIBYTE,
);

mkdirSync(STATE, { recursive: true });

function keep(chunk) {
  appendFileSync(DEV_LOG, chunk);
  if (statSync(DEV_LOG).size > MAX_LOG_BYTES) truncateSync(DEV_LOG, 0);
}

function run() {
  const child = spawn(
    process.execPath,
    [NEXT, "dev", "--hostname", "0.0.0.0", "--port", PORT],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_OPTIONS: `--max-old-space-size=${heapMegabytes}`,
      },
    },
  );
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.on("exit", (code) => {
    keep(`The development server ended with ${code}\n`);
    setTimeout(run, RESTART_MS);
  });
}

run();
