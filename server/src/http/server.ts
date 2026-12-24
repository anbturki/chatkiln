import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { HTTP_STATUS, MEBIBYTE } from "../constants.ts";
import { AppError, appErrorOf } from "../errors.ts";
import type { Logger } from "../logger.ts";
import type { Api } from "./api.ts";
import { sendJson, sendProblem } from "./exchange.ts";
import type { Page } from "./page.ts";

const ANY_ORIGIN = "http://server";
const API_PREFIX = "/v1/";
const HEALTH_PATHS = new Set(["/healthz", "/readyz"]);

/** All the cookies a browser keeps for one site fit, so that a request with too many can still be read. */
const MAX_HEADER_BYTES = MEBIBYTE;
const MAX_COOKIE_LENGTH = 16_384;
const MAX_ADDRESS_LENGTH = 8_192;
const COOKIES_CLEARED =
  "The cookies for this address were too large and are cleared now. Load the page again, and sign in.\n";
const COOKIES_TOO_LARGE =
  "The cookies for this address are too large. Type the address again to clear them.\n";
const OPENED_BY_A_PERSON = new Set(["none", "same-origin"]);

/**
 * A preview can fill the page's cookies until no request is answered. This has
 * the browser empty them, but only when a person opens the page: another site
 * must not be able to sign them out.
 */
function refuseCookies({ headers }: IncomingMessage, response: ServerResponse) {
  const isOpened =
    headers["sec-fetch-dest"] === "document" &&
    OPENED_BY_A_PERSON.has(String(headers["sec-fetch-site"]));
  if (isOpened) response.setHeader("clear-site-data", '"cookies"');
  response.writeHead(HTTP_STATUS.headersTooLarge, {
    "content-type": "text/plain",
    "cache-control": "no-store",
  });
  response.end(isOpened ? COOKIES_CLEARED : COOKIES_TOO_LARGE);
}

export interface ServerOptions {
  readonly api: Api;
  readonly page: Page;
  readonly origin: string;
  readonly logger: Logger;
}

export function createHttpServer({ api, page, origin, logger }: ServerOptions) {
  const ownHost = new URL(origin).host;

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const { url = "/", headers } = request;
    if (url.length > MAX_ADDRESS_LENGTH) throw new AppError("invalid_request");
    if ((headers.cookie ?? "").length > MAX_COOKIE_LENGTH) {
      refuseCookies(request, response);
      return;
    }
    const address = URL.parse(url, ANY_ORIGIN);
    if (address === null) throw new AppError("invalid_request");
    const { pathname, searchParams, search } = address;
    if (HEALTH_PATHS.has(pathname)) {
      sendJson(response, HTTP_STATUS.ok, { ok: true });
      return;
    }
    if (pathname.startsWith(API_PREFIX)) {
      const path = pathname.slice(API_PREFIX.length - 1);
      await api({ request, response, query: searchParams }, path);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      throw new AppError("not_found");
    }
    // Sign-in and the preview work at one address only.
    if (request.headers.host !== ownHost) {
      const location = `${origin}${pathname}${search}`;
      response.writeHead(HTTP_STATUS.permanentRedirect, { location }).end();
      return;
    }
    page.send(response, pathname);
  }

  return createServer(
    { maxHeaderSize: MAX_HEADER_BYTES },
    (request, response) => {
      answer(request, response).catch((failure) => {
        const error = appErrorOf(failure);
        if (error.status >= HTTP_STATUS.serverError) {
          const { method, url } = request;
          logger.error({ err: error, method, url }, "a request failed");
        }
        sendProblem(response, error);
      });
    },
  );
}
