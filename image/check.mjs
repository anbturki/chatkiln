// Prints what is wrong with the app as JSON: type errors, and pages that fail to open.
import { execFile } from "node:child_process";
import { closeSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { APP_URL, DEV_LOG, TSC } from "./places.mjs";

const MAX_ISSUES = 25;
const MAX_MESSAGE = 1_500;
const PAGE_MS = 45_000;
const FIRST_SERVER_ERROR = 500;
const NOT_FOUND = 404;
const TYPE_ERROR = /^(.+?\(\d+,\d+\)): error (TS\d+: .+)$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: colours in the server's output
const COLOURS = /\u001b\[[0-9;]*m/g;

function typeIssues() {
  return new Promise((resolve) => {
    const args = [
      TSC,
      "--noEmit",
      "--incremental",
      "false",
      "--pretty",
      "false",
    ];
    execFile(process.execPath, args, (_, stdout) => {
      const issues = [];
      for (const line of stdout.split("\n")) {
        const found = TYPE_ERROR.exec(line);
        if (found) issues.push({ where: found[1], message: found[2] });
        else if (issues.length > 0 && line.startsWith("  ")) {
          issues.at(-1).message += `\n${line}`;
        }
      }
      resolve(issues);
    });
  });
}

/** Addresses of the pages that need no value in their path. */
function pages(folder = "app", address = "") {
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isFile() && /^page\.(tsx|jsx|ts|js)$/.test(entry.name)) {
      found.push(address || "/");
    }
    const isSkipped = /^[_@[]/.test(entry.name) || entry.name.startsWith("(.");
    if (!entry.isDirectory() || isSkipped) continue;
    const isGroup = entry.name.startsWith("(");
    const below = isGroup ? address : `${address}/${entry.name}`;
    found.push(...pages(`${folder}/${entry.name}`, below));
  }
  return found;
}

const logSize = () => statSync(DEV_LOG, { throwIfNoEntry: false })?.size ?? 0;

function logSince(start) {
  const length = Math.max(0, logSize() - start);
  const buffer = Buffer.alloc(length);
  const file = openSync(DEV_LOG, "r");
  readSync(file, buffer, 0, length, start);
  closeSync(file);
  return buffer.toString("utf8").replace(COLOURS, "").trim();
}

async function pageIssue(address) {
  const start = logSize();
  try {
    const response = await fetch(`${APP_URL}${address}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(PAGE_MS),
    });
    await response.text();
    const isBroken =
      response.status >= FIRST_SERVER_ERROR || response.status === NOT_FOUND;
    const said = logSince(start);
    if (!isBroken && !said.includes("⨯")) return null;
    return { where: address, message: `Status ${response.status}. ${said}` };
  } catch (error) {
    return { where: address, message: `Did not open: ${error.message}` };
  }
}

const issues = await typeIssues();
for (const address of pages()) {
  const issue = await pageIssue(address);
  if (issue !== null) issues.push(issue);
}
const shown = issues.slice(0, MAX_ISSUES).map(({ where, message }) => ({
  where,
  message: message.slice(0, MAX_MESSAGE),
}));
process.stdout.write(JSON.stringify({ issues: shown }));
