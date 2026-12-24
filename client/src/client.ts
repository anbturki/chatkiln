import { apiErrorOf } from "./api-error.ts";
import type {
  App,
  AppSummary,
  AppWithTurns,
  DatabaseReview,
  Page,
  PageOptions,
  Preview,
  PublishInput,
  ServerInfo,
  Turn,
} from "./types.ts";

export interface BuilderClientOptions {
  /** Where the server is, such as `https://build.example.com`. */
  readonly url: string;
  /** Leave it out in the server's own page, where the session cookie is used. Keep it away from browsers. */
  readonly apiKey?: string;
  readonly fetch?: typeof fetch;
}

interface Call {
  readonly method?: "GET" | "POST" | "PATCH" | "DELETE";
  readonly json?: unknown;
}

export interface WaitOptions {
  readonly everyMs?: number;
  readonly signal?: AbortSignal;
}

const DEFAULT_WAIT_MS = 1_000;

function pageQuery({ limit, cursor }: PageOptions): string {
  const query = new URLSearchParams();
  if (limit !== undefined) query.set("limit", String(limit));
  if (cursor !== undefined) query.set("cursor", cursor);
  return query.size === 0 ? "" : `?${query}`;
}

export function createBuilderClient(options: BuilderClientOptions) {
  const base = options.url.replace(/\/+$/, "");
  const send = options.fetch ?? fetch;

  async function call(path: string, request: Call = {}): Promise<Response> {
    const headers = new Headers();
    if (options.apiKey !== undefined) {
      headers.set("authorization", `Bearer ${options.apiKey}`);
    }
    if (request.json !== undefined) {
      headers.set("content-type", "application/json");
    }
    const response = await send(`${base}/v1${path}`, {
      method: request.method ?? "GET",
      headers,
      body: JSON.stringify(request.json),
      // A redirect could carry the key to another address.
      redirect: "error",
    });
    if (!response.ok) throw await apiErrorOf(response);
    return response;
  }

  async function read<T>(path: string, request?: Call): Promise<T> {
    const response = await call(path, request);
    return (await response.json()) as T;
  }

  async function change(path: string, request: Call): Promise<void> {
    const response = await call(path, request);
    await response.body?.cancel();
  }

  const appPath = (id: string) => `/apps/${encodeURIComponent(id)}`;
  const getApp = (id: string) => read<AppWithTurns>(appPath(id));

  async function waitUntil(
    id: string,
    isOver: (app: AppWithTurns) => boolean,
    { everyMs = DEFAULT_WAIT_MS, signal }: WaitOptions = {},
  ): Promise<AppWithTurns> {
    for (;;) {
      signal?.throwIfAborted();
      const app = await getApp(id);
      if (isOver(app)) return app;
      await new Promise((resolve) => setTimeout(resolve, everyMs));
    }
  }

  return {
    info: () => read<ServerInfo>("/info"),

    signIn: (password: string) =>
      change("/session", { method: "POST", json: { password } }),
    signOut: () => change("/session", { method: "DELETE" }),

    /** Makes an app and starts the first turn. */
    createApp: (request: string) =>
      read<App>("/apps", { method: "POST", json: { request } }),
    getApp,
    listApps: (page: PageOptions = {}) =>
      read<Page<AppSummary>>(`/apps${pageQuery(page)}`),
    renameApp: (id: string, name: string) =>
      read<App>(appPath(id), { method: "PATCH", json: { name } }),
    /** Removes the app, its versions and what is published. Its database is left as it is. */
    deleteApp: (id: string) => change(appPath(id), { method: "DELETE" }),

    /** Asks for a change. It runs on the server; follow it with `waitForTurn` or the event stream. */
    ask: (id: string, request: string) =>
      read<Turn>(`${appPath(id)}/turns`, { method: "POST", json: { request } }),
    stop: (id: string) =>
      change(`${appPath(id)}/turns/stop`, { method: "POST" }),
    waitForTurn: (id: string, options?: WaitOptions) =>
      waitUntil(id, (app) => app.turns.at(-1)?.status !== "running", options),

    /** Starts the preview when it is not running. */
    preview: (id: string) =>
      read<Preview>(`${appPath(id)}/preview`, { method: "POST" }),

    /** The source as a gzipped tar. */
    source: async (id: string, version: number) =>
      (await call(`${appPath(id)}/versions/${version}/source`)).blob(),
    /** Makes a new version with the files of an earlier one. */
    restore: (id: string, version: number) =>
      read<App>(`${appPath(id)}/versions/${version}/restore`, {
        method: "POST",
      }),

    /** What publishing would change in the app's database. */
    reviewDatabase: (id: string, version?: number) =>
      read<DatabaseReview>(`${appPath(id)}/database-review`, {
        method: "POST",
        json: { version },
      }),
    publish: (id: string, input: PublishInput = {}) =>
      read<App>(`${appPath(id)}/publishes`, { method: "POST", json: input }),
    waitForPublish: (id: string, options?: WaitOptions) =>
      waitUntil(id, (app) => app.lastPublish?.status !== "running", options),
    /** Takes the app offline. Its database is left as it is. */
    unpublish: (id: string) =>
      change(`${appPath(id)}/publication`, { method: "DELETE" }),
  };
}

export type BuilderClient = ReturnType<typeof createBuilderClient>;
