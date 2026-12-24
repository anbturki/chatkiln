import { execFile } from "node:child_process";
import { type IncomingHttpHeaders, request } from "node:http";
import { text } from "node:stream/consumers";
import { promisify } from "node:util";
import { type App, type AppWithTurns, createBuilderClient } from "chatkiln";

const { BUILDER_API_KEY = "", BUILDER_PORT } = process.env;
if (BUILDER_API_KEY === "") throw new Error("Run sh scripts/test.sh");

const LOOPBACK = "127.0.0.1";
export const SERVER = `http://chatkiln.localhost:${BUILDER_PORT}`;
export const client = createBuilderClient({
  url: `http://${LOOPBACK}:${BUILDER_PORT}`,
  apiKey: BUILDER_API_KEY,
});

const WAIT = { everyMs: 250 };

export interface Answer {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

interface Visit {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
}

/** Every name below localhost is this host, also where the resolver does not say so. */
export function visit(address: string, options: Visit = {}): Promise<Answer> {
  const { host, port, pathname, search } = new URL(address);
  return new Promise((resolve, reject) => {
    const sent = request(
      {
        host: LOOPBACK,
        port,
        path: `${pathname}${search}`,
        method: options.method,
        headers: { host, ...options.headers },
      },
      async (response) => {
        const { statusCode = 0, headers } = response;
        resolve({ status: statusCode, headers, body: await text(response) });
      },
    );
    sent.on("error", reject);
    sent.end(options.body);
  });
}

const cookiesOf = ({ headers }: Answer) =>
  (headers["set-cookie"] ?? []).map((cookie) => cookie.split(";")[0]).join(";");

/** Opens a path of the preview as a browser does: the link first, then with its cookie. */
export async function visitPreview(app: string, path = "/"): Promise<Answer> {
  const { url } = await client.preview(app);
  const opened = await visit(url);
  const cookie = cookiesOf(opened);
  return visit(new URL(path, url).href, { headers: { cookie } });
}

export async function made(request: string): Promise<AppWithTurns> {
  const { id } = await client.createApp(request);
  return client.waitForTurn(id, WAIT);
}

export async function changed(
  app: App,
  request: string,
): Promise<AppWithTurns> {
  await client.ask(app.id, request);
  return client.waitForTurn(app.id, WAIT);
}

export const wrote = (app: App, path: string, content: string) =>
  changed(app, `write ${path}:\n${content}`);

export async function published(app: App): Promise<AppWithTurns> {
  await client.publish(app.id);
  return client.waitForPublish(app.id, WAIT);
}

export const compose = async (...args: string[]) =>
  (await promisify(execFile)("docker", ["compose", ...args])).stdout;
