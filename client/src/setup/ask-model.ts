import { readFile } from "node:fs/promises";
import { text as readAll } from "node:stream/consumers";
import {
  checkModel,
  isCompatible,
  type Model,
  type Provider,
  parseKey,
  parseModelName,
  parseModelUrl,
  type RealProvider,
  SCRIPTED,
} from "./model-provider.ts";
import type { SettingName } from "./options.ts";
import type { Answers } from "./settings.ts";
import { type Choice, print } from "./terminal.ts";
import { UsageError } from "./usage-error.ts";

export const KEY_VARIABLE = "MODEL_PROVIDER_KEY";
const STANDARD_INPUT = "-";
const DEFAULT_MONTHLY_USD = "20";
const NO_LIMIT = "0";
const AMOUNT = /^\d{1,7}(\.\d{1,2})?$/;

const PROVIDER_CHOICES: readonly Choice<Provider>[] = [
  { value: SCRIPTED, label: "None yet: a fixed script answers. No account" },
  { value: "anthropic", label: "Anthropic" },
  { value: "openai", label: "OpenAI" },
  {
    value: "openai-compatible",
    label: "Another server that speaks OpenAI's format",
  },
];

const FOR_A_MODEL: readonly SettingName[] = [
  "model",
  "model-url",
  "model-key-file",
  "monthly-usd",
];

export interface ChosenModel extends Model {
  readonly monthlyUsd: string;
}

interface Key {
  readonly value: string;
  /** Whether the person can type another one. */
  readonly isTyped: boolean;
  readonly source: string;
}

function parseAmount(text: string): string {
  if (AMOUNT.test(text)) return Number(text) === 0 ? "" : text;
  throw new UsageError("Give an amount in US dollars, such as 20.");
}

async function readKey(provider: Provider, answers: Answers): Promise<Key> {
  const file = answers.given("model-key-file");
  if (file !== undefined) {
    const content =
      file === STANDARD_INPUT
        ? await readAll(process.stdin)
        : await readFile(file, "utf8").catch(() => {
            throw new UsageError(`Could not read ${file}.`);
          });
    const source =
      file === STANDARD_INPUT
        ? "the key from standard input"
        : `the key in ${file}`;
    return { value: parseKey(content.trim()), isTyped: false, source };
  }
  const variable = process.env[KEY_VARIABLE];
  if (variable) {
    const source = `${KEY_VARIABLE} from your environment`;
    return { value: parseKey(variable), isTyped: false, source };
  }
  const isOptional = isCompatible(provider);
  if (answers.terminal === null) {
    if (isOptional) return { value: "", isTyped: false, source: "no key" };
    throw new UsageError(
      `Give the provider's key in --model-key-file or ${KEY_VARIABLE}.`,
    );
  }
  const question = isOptional
    ? "Key of that server, empty if it needs none (not shown)"
    : "Key of the provider (not shown)";
  const value = await answers.terminal.askSecret(question, (typed) =>
    isOptional && typed === "" ? "" : parseKey(typed),
  );
  return { value, isTyped: true, source: "the key you typed" };
}

async function askLimit(provider: Provider, answers: Answers): Promise<string> {
  const isKnownPrice = !isCompatible(provider);
  if (!isKnownPrice && answers.given("monthly-usd") === undefined) return "";
  return answers.read({
    name: "monthly-usd",
    text: `Stop the model after this many US dollars in a month, ${NO_LIMIT} for no limit`,
    parse: parseAmount,
    fallback: DEFAULT_MONTHLY_USD,
  });
}

async function askOnce(
  provider: RealProvider,
  answers: Answers,
): Promise<{ model: Model; key: Key }> {
  const url = isCompatible(provider)
    ? await answers.read({
        name: "model-url",
        text: "Address of the server, such as https://models.example.com/v1",
        parse: parseModelUrl,
      })
    : undefined;
  const name = await answers.read({
    name: "model",
    text: "The provider's name for the model",
    parse: parseModelName,
  });
  const key = await readKey(provider, answers);
  return { model: { provider, name, url, key: key.value }, key };
}

/** `false` when the person wants to give the settings again. */
async function isTaken(
  model: Model,
  { isTyped, source }: Key,
  { terminal, given }: Answers,
): Promise<boolean> {
  while (true) {
    print("Asking the provider about the key and the model.");
    const result = await checkModel(model);
    if (result === "accepted") {
      print(`It knows ${model.name} and takes the key.\n`);
      return true;
    }
    if (result === "refused") {
      const refusal = `The provider refused ${source}.`;
      if (terminal === null || !isTyped) {
        throw new UsageError(`${refusal} Nothing was written.`);
      }
      print(`${refusal} Let us do this again.\n`);
      return false;
    }
    if (result === "unknown-model") {
      const problem = `The provider does not list a model named ${model.name} for this key.`;
      if (terminal === null || given("model") !== undefined) {
        throw new UsageError(`${problem} Nothing was written.`);
      }
      print(`${problem} Let us do this again.\n`);
      return false;
    }
    const problem = "Could not check it: the provider gave no useful answer.";
    if (terminal === null) {
      throw new UsageError(
        `${problem} Try again, or go on with --no-key-check. Nothing was written.`,
      );
    }
    const triesAgain = await terminal.choose(problem, [
      { value: true, label: "Try again" },
      { value: false, label: "Go on without the check" },
    ]);
    if (!triesAgain) return true;
  }
}

export async function askModel(
  answers: Answers,
  checksKey: boolean,
): Promise<ChosenModel | null> {
  const stray = FOR_A_MODEL.find((name) => answers.given(name) !== undefined);
  if (stray !== undefined && answers.given("provider") === undefined) {
    throw new UsageError(`--${stray} needs --provider.`);
  }
  while (true) {
    const provider = await answers.choose(
      "provider",
      "Which model writes the apps?",
      PROVIDER_CHOICES,
    );
    if (provider === SCRIPTED) return null;
    print(
      "The key is saved in the .env of the new folder, for you alone to read: the containers need it at each start.",
    );
    const { model, key } = await askOnce(provider, answers);
    if (!checksKey || (await isTaken(model, key, answers))) {
      return { ...model, monthlyUsd: await askLimit(provider, answers) };
    }
  }
}
