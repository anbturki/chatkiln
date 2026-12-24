import { access, chmod, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import {
  createAdminClient,
  type ModelInput,
  PROVIDER_KINDS,
  type ProviderInput,
} from "modelwicket";
import { z } from "zod";
import {
  DEFAULT_OUTPUT_TOKENS,
  SCRIPTED_MODEL,
  SECOND_MS,
} from "./constants.ts";
import { createLogger } from "./logger.ts";

const KEY_NAME = "builder";
const PROVIDER = "builder";
const TRIES = 60;
const OWNER_ONLY = 0o600;

const given = Object.entries(process.env).filter(([, value]) => value !== "");
const env = z
  .object({
    BUILDER_MODELS_URL: z.url(),
    BUILDER_MODELS_KEY_FILE: z.string(),
    BUILDER_MAX_OUTPUT_TOKENS: z.coerce.number().default(DEFAULT_OUTPUT_TOKENS),
    MODELS_ADMIN_KEY: z.string(),
    MODEL_NAME: z.string().default(SCRIPTED_MODEL),
    MODEL_PROVIDER: z.enum(PROVIDER_KINDS).optional(),
    MODEL_PROVIDER_URL: z.url().optional(),
    MODEL_PROVIDER_KEY: z.string().optional(),
    MODEL_MONTHLY_USD: z.coerce.number().positive().optional(),
    SCRIPTED_MODEL_URL: z.url(),
  })
  .parse(Object.fromEntries(given));

const logger = createLogger("models-setup", "info");
const admin = createAdminClient({
  url: env.BUILDER_MODELS_URL,
  key: env.MODELS_ADMIN_KEY,
});

function providerInput(): ProviderInput {
  if (env.MODEL_NAME === SCRIPTED_MODEL) {
    return {
      kind: "openai-compatible",
      base_url: env.SCRIPTED_MODEL_URL,
      api_key: null,
    };
  }
  if (env.MODEL_PROVIDER === undefined) {
    throw new Error("Set MODEL_PROVIDER for the model in MODEL_NAME");
  }
  return {
    kind: env.MODEL_PROVIDER,
    base_url: env.MODEL_PROVIDER_URL,
    api_key: env.MODEL_PROVIDER_KEY ?? null,
  };
}

async function untilUp(): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await admin.keys.list();
      return;
    } catch (error) {
      if (attempt === TRIES) throw error;
      await sleep(SECOND_MS);
    }
  }
}

const hasKeyFile = () =>
  access(env.BUILDER_MODELS_KEY_FILE).then(
    () => true,
    () => false,
  );

await untilUp();
await admin.providers.put(PROVIDER, providerInput());
const model: ModelInput = {
  provider: PROVIDER,
  max_output_tokens: env.BUILDER_MAX_OUTPUT_TOKENS,
};
await admin.models.put(env.MODEL_NAME, model);

const limit =
  env.MODEL_MONTHLY_USD === undefined
    ? null
    : { usd: String(env.MODEL_MONTHLY_USD), window: "month" as const };
const { data: keys } = await admin.keys.list();
const mine = keys.filter(
  ({ name, revoked_at }) => name === KEY_NAME && revoked_at === null,
);
if (await hasKeyFile()) {
  for (const { id } of mine) await admin.keys.change(id, { limit });
} else {
  for (const { id } of mine) await admin.keys.revoke(id);
  const { key } = await admin.keys.create({
    name: KEY_NAME,
    allowed_models: null,
    limit,
  });
  await writeFile(env.BUILDER_MODELS_KEY_FILE, key, { mode: OWNER_ONLY });
  await chmod(env.BUILDER_MODELS_KEY_FILE, OWNER_ONLY);
}
logger.info({ model: env.MODEL_NAME, limit }, "the gateway knows the model");
