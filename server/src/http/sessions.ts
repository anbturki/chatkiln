import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { IncomingMessage } from "node:http";
import { DAY_MS, MINUTE_MS, SECOND_MS } from "../constants.ts";
import { AppError } from "../errors.ts";
import type { Store } from "../store/store.ts";

const TOKEN_BYTES = 32;
const TRIES_PER_MINUTE = 10;
const READING = new Set(["GET", "HEAD"]);
const BEARER = "Bearer ";

export interface SessionsOptions {
  readonly store: Store;
  readonly password: string;
  readonly apiKey?: string;
  /** The page's own origin. */
  readonly origin: string;
  readonly days: number;
}

function isSame(given: string, expected: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** Who may use the server: a signed-in browser on the server's own page, or a holder of the API key. */
export class Sessions {
  readonly #options: SessionsOptions;
  readonly #cookie: string;
  readonly #isSecure: boolean;
  #wrongTries: number[] = [];

  constructor(options: SessionsOptions) {
    this.#options = options;
    this.#isSecure = options.origin.startsWith("https:");
    this.#cookie = this.#isSecure ? "__Host-chatkiln" : "chatkiln";
  }

  /** Gives back the cookie to set. */
  signIn(password: string): string {
    const recently = Date.now() - MINUTE_MS;
    this.#wrongTries = this.#wrongTries.filter((at) => at > recently);
    if (this.#wrongTries.length >= TRIES_PER_MINUTE) {
      throw new AppError("too_many_attempts");
    }
    if (!isSame(password, this.#options.password)) {
      this.#wrongTries.push(Date.now());
      throw new AppError("wrong_password");
    }
    const token = randomBytes(TOKEN_BYTES).toString("base64url");
    const lifeMs = this.#options.days * DAY_MS;
    this.#options.store.addSession(this.#hashOf(token), Date.now() + lifeMs);
    return this.#cookieOf(token, lifeMs / SECOND_MS);
  }

  /** Gives back the cookie that clears the old one. */
  signOut(request: IncomingMessage): string {
    for (const token of this.#tokensOf(request)) {
      this.#options.store.deleteSession(this.#hashOf(token));
    }
    return this.#cookieOf("", 0);
  }

  hasApiKey(request: IncomingMessage): boolean {
    const { authorization = "" } = request.headers;
    const { apiKey } = this.#options;
    if (apiKey === undefined || !authorization.startsWith(BEARER)) return false;
    return isSame(authorization.slice(BEARER.length), apiKey);
  }

  require(request: IncomingMessage): void {
    if (this.hasApiKey(request)) return;
    this.requireOwnPage(request);
    // A preview can set a cookie of the same name, so one that is not ours must not hide the real one.
    const isKnown = this.#tokensOf(request).some((token) =>
      this.#options.store.hasSession(this.#hashOf(token)),
    );
    if (!isKnown) throw new AppError("unauthorized");
  }

  isAllowed(request: IncomingMessage): boolean {
    try {
      this.require(request);
      return true;
    } catch {
      return false;
    }
  }

  /** Previews can share the page's site, so the cookie alone does not tell them apart. */
  requireOwnPage(request: IncomingMessage): void {
    const { origin } = this.#options;
    const { host, origin: from } = request.headers;
    const site = request.headers["sec-fetch-site"];
    const isHere = host === new URL(origin).host;
    const isReading = READING.has(request.method ?? "");
    const isOwn =
      site === undefined
        ? from === origin || (isReading && from === undefined)
        : site === "same-origin" || (isReading && site === "none");
    if (!isHere || !isOwn) throw new AppError("unauthorized");
  }

  /** Bound to the password, so a new one ends every session. */
  #hashOf(token: string): string {
    const { password } = this.#options;
    return createHmac("sha256", password).update(token).digest("hex");
  }

  #tokensOf(request: IncomingMessage): string[] {
    const prefix = `${this.#cookie}=`;
    return (request.headers.cookie ?? "")
      .split(";")
      .map((part) => part.trim())
      .filter((part) => part.startsWith(prefix))
      .map((part) => part.slice(prefix.length));
  }

  #cookieOf(token: string, seconds: number): string {
    const secure = this.#isSecure ? "; Secure" : "";
    return `${this.#cookie}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure}`;
  }
}
