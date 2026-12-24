import type { IncomingMessage, ServerResponse } from "node:http";
import { type AppEvent, EVENT, type ServerInfo } from "chatkiln";
import type { Builder } from "../application/builder.ts";
import type { Events } from "../application/events.ts";
import { HTTP_STATUS, MEBIBYTE, SECOND_MS } from "../constants.ts";
import { AppError } from "../errors.ts";
import { readJson, sendJson, sendNothing } from "./exchange.ts";
import {
  pageSchema,
  parseInput,
  publishSchema,
  renameSchema,
  requestSchema,
  reviewSchema,
  signInSchema,
  versionSchema,
} from "./schemas.ts";
import type { Sessions } from "./sessions.ts";

const HEARTBEAT_MS = 15 * SECOND_MS;
/** A page that reads slower than this is let go; it connects again by itself. */
const MAX_WAITING_BYTES = 4 * MEBIBYTE;

export interface ApiOptions {
  readonly builder: Builder;
  readonly events: Events;
  readonly sessions: Sessions;
  readonly info: ServerInfo;
}

interface Exchange {
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
  readonly query: URLSearchParams;
}

type Handler = (exchange: Exchange, ...parts: string[]) => unknown;

interface Route {
  readonly method: string;
  readonly pattern: RegExp;
  readonly handle: Handler;
}

/** `:name` stands for one part of the path. */
function route(method: string, path: string, handle: Handler): Route {
  const pattern = new RegExp(`^${path.replace(/:\w+/g, "([\\w-]+)")}$`);
  return { method, pattern, handle };
}

export function createApi({ builder, events, sessions, info }: ApiOptions) {
  const bodyOf = ({ request }: Exchange) => readJson(request, MEBIBYTE);
  const ok = ({ response }: Exchange, body: unknown) =>
    sendJson(response, HTTP_STATUS.ok, body);

  function follow({ request, response }: Exchange, id: string): void {
    const { turns, ...app } = builder.appWithTurns(id);
    response.writeHead(HTTP_STATUS.ok, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    });
    const send = (event: AppEvent) => {
      response.write(`data: ${JSON.stringify(event)}\n\n`);
      if (response.writableLength > MAX_WAITING_BYTES) response.destroy();
    };
    for (const turn of turns) send({ type: EVENT.turn, turn });
    send({ type: EVENT.app, app });
    const stopListening = events.listen(id, send);
    const heartbeat = setInterval(() => {
      if (sessions.isAllowed(request)) response.write(": \n\n");
      else response.end();
    }, HEARTBEAT_MS);
    response.on("close", () => {
      clearInterval(heartbeat);
      stopListening();
    });
  }

  function listApps(exchange: Exchange): void {
    const query = Object.fromEntries(exchange.query);
    const { limit, cursor } = parseInput(pageSchema, query);
    const found = builder.apps(limit + 1, cursor);
    const data = found.slice(0, limit);
    const hasMore = found.length > limit;
    const nextCursor = hasMore ? (data.at(-1)?.id ?? null) : null;
    ok(exchange, { data, nextCursor });
  }

  async function sendSource(exchange: Exchange, id: string, version: string) {
    const number = parseInput(versionSchema, version);
    const archive = await builder.source(id, number);
    exchange.response.writeHead(HTTP_STATUS.ok, {
      "content-type": "application/gzip",
      "content-disposition": `attachment; filename="app-v${number}.tar.gz"`,
      "cache-control": "no-store",
    });
    exchange.response.end(archive);
  }

  const routes: readonly Route[] = [
    route("GET", "/info", (exchange) => ok(exchange, info)),
    route("GET", "/apps", listApps),
    route("POST", "/apps", async (exchange) => {
      const { request } = parseInput(requestSchema, await bodyOf(exchange));
      const app = builder.createApp(request);
      sendJson(exchange.response, HTTP_STATUS.created, app);
    }),
    route("GET", "/apps/:id", (exchange, id = "") =>
      ok(exchange, builder.appWithTurns(id)),
    ),
    route("PATCH", "/apps/:id", async (exchange, id = "") => {
      const { name } = parseInput(renameSchema, await bodyOf(exchange));
      ok(exchange, builder.rename(id, name));
    }),
    route("DELETE", "/apps/:id", async ({ response }, id = "") => {
      await builder.deleteApp(id);
      sendNothing(response);
    }),
    route("GET", "/apps/:id/events", (exchange, id = "") =>
      follow(exchange, id),
    ),
    route("POST", "/apps/:id/turns", async (exchange, id = "") => {
      const { request } = parseInput(requestSchema, await bodyOf(exchange));
      sendJson(
        exchange.response,
        HTTP_STATUS.accepted,
        builder.ask(id, request),
      );
    }),
    route("POST", "/apps/:id/turns/stop", async ({ response }, id = "") => {
      await builder.stop(id);
      sendNothing(response);
    }),
    route("POST", "/apps/:id/preview", async (exchange, id = "") =>
      ok(exchange, await builder.preview(id)),
    ),
    route(
      "GET",
      "/apps/:id/versions/:version/source",
      (exchange, id, version) => sendSource(exchange, id ?? "", version ?? ""),
    ),
    route(
      "POST",
      "/apps/:id/versions/:version/restore",
      async (exchange, id = "", version = "") =>
        ok(
          exchange,
          await builder.restore(id, parseInput(versionSchema, version)),
        ),
    ),
    route("POST", "/apps/:id/database-review", async (exchange, id = "") => {
      const { version } = parseInput(reviewSchema, await bodyOf(exchange));
      ok(exchange, await builder.reviewDatabase(id, version));
    }),
    route("POST", "/apps/:id/publishes", async (exchange, id = "") => {
      const input = parseInput(publishSchema, await bodyOf(exchange));
      sendJson(
        exchange.response,
        HTTP_STATUS.accepted,
        await builder.publish(id, input),
      );
    }),
    route("DELETE", "/apps/:id/publication", async ({ response }, id = "") => {
      await builder.unpublish(id);
      sendNothing(response);
    }),
  ];

  async function session(exchange: Exchange): Promise<void> {
    const { request, response } = exchange;
    if (request.method === "GET") {
      sessions.require(request);
      sendNothing(response);
      return;
    }
    sessions.requireOwnPage(request);
    if (request.method === "POST") {
      const { password } = parseInput(signInSchema, await bodyOf(exchange));
      response.setHeader("set-cookie", sessions.signIn(password));
    } else if (request.method === "DELETE") {
      response.setHeader("set-cookie", sessions.signOut(request));
    } else throw new AppError("not_found");
    sendNothing(response);
  }

  /** `path` is what follows `/v1`. */
  return async (exchange: Exchange, path: string): Promise<void> => {
    if (path === "/session") return session(exchange);
    sessions.require(exchange.request);
    for (const { method, pattern, handle } of routes) {
      if (method !== exchange.request.method) continue;
      const match = pattern.exec(path);
      if (match === null) continue;
      await handle(exchange, ...match.slice(1));
      return;
    }
    throw new AppError("not_found");
  };
}

export type Api = ReturnType<typeof createApi>;
