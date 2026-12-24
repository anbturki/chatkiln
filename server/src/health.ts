const TIMEOUT_MS = 3_000;

const port = process.env.BUILDER_PORT || 3450;
const { ok } = await fetch(`http://127.0.0.1:${port}/readyz`, {
  signal: AbortSignal.timeout(TIMEOUT_MS),
});
process.exit(ok ? 0 : 1);
