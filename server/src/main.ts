import { join } from "node:path";
import { createSandboxClient } from "boxhatch";
import { createChatClient } from "modelwicket";
import { createDatabaseClient } from "pgorchard";
import { createDeployClient } from "shipnook";
import { DeployHosting } from "./adapters/deploy-hosting.ts";
import { GatewayModel } from "./adapters/gateway-model.ts";
import { ReviewedDatabase } from "./adapters/reviewed-database.ts";
import { SandboxWorkspaces } from "./adapters/sandbox-workspaces.ts";
import { Builder } from "./application/builder.ts";
import { Events } from "./application/events.ts";
import { Publisher } from "./application/publisher.ts";
import { Turns } from "./application/turns.ts";
import { Versions } from "./application/versions.ts";
import { WorkspacePool } from "./application/workspace-pool.ts";
import { SCRIPTED_MODEL } from "./constants.ts";
import { modelsKeyOf, readEnv } from "./env.ts";
import { createApi } from "./http/api.ts";
import { Page } from "./http/page.ts";
import { createHttpServer } from "./http/server.ts";
import { Sessions } from "./http/sessions.ts";
import { createLogger } from "./logger.ts";
import { Archives } from "./store/archives.ts";
import { Store } from "./store/store.ts";

const env = readEnv();
const logger = createLogger("builder", env.LOG_LEVEL);
const store = new Store(env.BUILDER_DATA_FOLDER);
const archives = new Archives(join(env.BUILDER_DATA_FOLDER, "versions"));
const events = new Events();
store.endWhatWasRunning();

const workspaces = new SandboxWorkspaces({
  client: createSandboxClient({
    url: env.BUILDER_SANDBOX_URL,
    apiKey: env.BUILDER_SANDBOX_KEY,
  }),
  memoryMb: env.BUILDER_WORKSPACE_MEMORY_MB,
  idleSeconds: env.BUILDER_WORKSPACE_IDLE_SECONDS,
  starterFolder: env.BUILDER_STARTER_FOLDER,
});
const model = new GatewayModel({
  client: () =>
    createChatClient({ url: env.BUILDER_MODELS_URL, key: modelsKeyOf(env) }),
  model: env.BUILDER_MODEL,
  maxOutputTokens: env.BUILDER_MAX_OUTPUT_TOKENS,
});
const hosting = new DeployHosting(
  createDeployClient({
    url: env.BUILDER_DEPLOY_URL,
    apiKey: env.BUILDER_DEPLOY_KEY,
    allowHttp: true,
  }),
);
const databases = new Map(
  env.BUILDER_DATABASES.map(({ name, url, key, appUrl }) => [
    name,
    new ReviewedDatabase(createDatabaseClient({ url, key }), appUrl),
  ]),
);

const announce = (app: string) => builder.announce(app);
const pool: WorkspacePool = new WorkspacePool({
  workspaces,
  store,
  archives,
  maxWorkspaces: env.BUILDER_MAX_WORKSPACES,
  isBusy: (app) => turns.isRunning(app),
  logger,
});
const versions = new Versions({
  store,
  archives,
  workspaces,
  keep: env.BUILDER_KEEP_VERSIONS,
});
const turns: Turns = new Turns({
  store,
  model,
  workspaces,
  pool,
  versions,
  events,
  limits: {
    maxModelCalls: env.BUILDER_TURN_MODEL_CALLS,
    maxTokens: env.BUILDER_TURN_TOKENS,
    maxMinutes: env.BUILDER_TURN_MINUTES,
  },
  announce,
  logger,
});
const publisher = new Publisher({
  store,
  archives,
  hosting,
  databases,
  announce,
  logger,
});
const builder = new Builder({
  store,
  archives,
  events,
  pool,
  versions,
  turns,
  publisher,
  logger,
});

const { protocol, host } = new URL(env.BUILDER_PREVIEW_URL);
const server = createHttpServer({
  api: createApi({
    builder,
    events,
    sessions: new Sessions({
      store,
      password: env.BUILDER_PASSWORD,
      apiKey: env.BUILDER_API_KEY,
      origin: env.BUILDER_URL,
      days: env.BUILDER_SESSION_DAYS,
    }),
    info: {
      model: env.BUILDER_MODEL,
      isScripted: env.BUILDER_MODEL === SCRIPTED_MODEL,
      hasDatabases: databases.size > 0,
    },
  }),
  page: new Page({
    folder: env.BUILDER_WEB_FOLDER,
    frameSource: `${protocol}//*.${host}`,
  }),
  origin: env.BUILDER_URL,
  logger,
});
server.listen(env.BUILDER_PORT);
logger.info({ url: env.BUILDER_URL, model: env.BUILDER_MODEL }, "ready");

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, async () => {
    server.close();
    // Keeps what running turns have made so far.
    await turns.stopAll();
    store.close();
    process.exit(0);
  });
}
