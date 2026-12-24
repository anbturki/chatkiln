import { readdirSync, readFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, join, relative } from "node:path";
import { HTTP_STATUS } from "../constants.ts";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const HASHED = "/assets/";
const INDEX = "/index.html";

export interface PageOptions {
  readonly folder: string;
  /** Where previews come from, with a wildcard for the sandbox's own name. */
  readonly frameSource: string;
}

/** The chat page: a few files, read once. */
export class Page {
  readonly #files = new Map<string, Buffer>();
  readonly #policy: string;

  constructor({ folder, frameSource }: PageOptions) {
    const entries = readdirSync(folder, {
      recursive: true,
      withFileTypes: true,
    });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name);
      this.#files.set(`/${relative(folder, path)}`, readFileSync(path));
    }
    this.#policy = [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      `frame-src ${frameSource}`,
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join("; ");
  }

  /** Any address that names no file is one the page itself knows about. */
  send(response: ServerResponse, path: string): void {
    const file = this.#files.has(path) ? path : INDEX;
    const isHashed = file.startsWith(HASHED);
    response.writeHead(HTTP_STATUS.ok, {
      "content-type":
        CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": isHashed
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      "content-security-policy": this.#policy,
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-resource-policy": "same-origin",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    });
    response.end(this.#files.get(file));
  }
}
