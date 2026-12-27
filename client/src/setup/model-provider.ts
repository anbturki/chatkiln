import { UsageError } from "./usage-error.ts";

export const SCRIPTED = "scripted";
const COMPATIBLE = "openai-compatible";
export const PROVIDERS = [SCRIPTED, "anthropic", "openai", COMPATIBLE] as const;
export type Provider = (typeof PROVIDERS)[number];
export type RealProvider = Exclude<Provider, typeof SCRIPTED>;
export const isCompatible = (provider: Provider) => provider === COMPATIBLE;

export const KEY_CHECKS = [
  "accepted",
  "refused",
  "unknown-model",
  "unreachable",
] as const;
export type KeyCheck = (typeof KEY_CHECKS)[number];

export interface Model {
  readonly provider: RealProvider;
  readonly name: string;
  /** Only for a server that speaks OpenAI's format. */
  readonly url?: string;
  readonly key: string;
}

const ANSWER_MS = 10_000;
const UNAUTHORIZED = 401;
const NOT_FOUND = 404;
const KEY = /^[\x21-\x26\x28-\x5b\x5d-\x7e]{1,512}$/;
const MODEL_NAME = /^[\w.:/@+-]{1,200}$/;
const PLAIN_URL = /^[\w.:/~@%[\]-]+$/;
const LOOPBACK = /^(localhost|.*\.localhost|127\..*|\[::1\])$/;

export function parseModelName(text: string): string {
  if (text === SCRIPTED) throw new UsageError("Name a real model.");
  if (MODEL_NAME.test(text)) return text;
  throw new UsageError("Give the name that the provider uses for the model.");
}

export function parseKey(text: string): string {
  if (KEY.test(text)) return text;
  throw new UsageError(
    "That is not a key: it is empty, or has spaces, line breaks or quotes.",
  );
}

export function parseModelUrl(text: string): string {
  const url = URL.parse(text);
  const isWeb = url?.protocol === "https:" || url?.protocol === "http:";
  if (url === null || !isWeb || !PLAIN_URL.test(text) || url.username) {
    throw new UsageError(
      "Give an address such as https://models.example.com/v1.",
    );
  }
  if (LOOPBACK.test(url.hostname)) {
    throw new UsageError(
      `Inside a container ${url.hostname} is the container itself. Use this machine's address on your network, or host.docker.internal with Docker Desktop.`,
    );
  }
  return text.replace(/\/+$/, "");
}

function requestFor({ provider, name, url, key }: Model) {
  const id = encodeURIComponent(name);
  if (provider === "anthropic") {
    return {
      address: `https://api.anthropic.com/v1/models/${id}`,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
    };
  }
  const headers = { authorization: `Bearer ${key}` };
  if (provider === "openai") {
    return { address: `https://api.openai.com/v1/models/${id}`, headers };
  }
  return {
    address: `${url}/models`,
    headers: key === "" ? undefined : headers,
  };
}

async function lists(response: Response, name: string): Promise<boolean> {
  const { data } = (await response.json()) as { data?: unknown };
  if (!Array.isArray(data)) throw new Error("No list of models");
  return data.some((model: { id?: unknown } | null) => model?.id === name);
}

/** Looks the model up, which costs nothing and changes nothing. */
export async function checkModel(model: Model): Promise<KeyCheck> {
  const { address, headers } = requestFor(model);
  try {
    const response = await fetch(address, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    if (response.status === UNAUTHORIZED) return "refused";
    if (isCompatible(model.provider)) {
      if (!response.ok) return "unreachable";
      return (await lists(response, model.name)) ? "accepted" : "unknown-model";
    }
    if (response.status === NOT_FOUND) return "unknown-model";
    return response.ok ? "accepted" : "unreachable";
  } catch {
    return "unreachable";
  }
}
