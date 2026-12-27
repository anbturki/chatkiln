import { relative } from "node:path";
import { parseOrigin } from "./address.ts";
import { askModel } from "./ask-model.ts";
import { requireDocker, startStack } from "./docker.ts";
import { envText, type Places } from "./env.ts";
import { newProject, parseNewFolder, quoted, writeFolder } from "./folder.ts";
import { askIsolation } from "./isolation.ts";
import { startProblem } from "./lifecycle.ts";
import { SETUP_USAGE } from "./options.ts";
import { busyPort, freePorts, parsePort } from "./ports.ts";
import { COMMAND, NAME } from "./product.ts";
import {
  type Answers,
  answersFrom,
  type Given,
  readGiven,
} from "./settings.ts";
import { givenSocket } from "./socket.ts";
import { openTerminal, print, type Terminal } from "./terminal.ts";
import { UsageError } from "./usage-error.ts";

const DEFAULT_PORT = 3450;
const PORTS = 3;
const DOCS = "https://github.com/anbturki/chatkiln/blob/main/docs";
const OWN_DOMAIN = ["page-url", "preview-url", "apps-url"] as const;

async function askPorts(answers: Answers) {
  const portsFrom = (text: string) => {
    const page = parsePort(text);
    const preview = answers.given("preview-port");
    const apps = answers.given("apps-port");
    return {
      page,
      preview: preview === undefined ? page + 1 : parsePort(preview),
      apps: apps === undefined ? page + 2 : parsePort(apps),
    };
  };
  const parse = async (text: string) => {
    const ports = portsFrom(text);
    const all = Object.values(ports);
    if (new Set(all).size < all.length) {
      throw new UsageError("The three ports have to differ.");
    }
    const busy = await busyPort(all);
    if (busy === null) return ports;
    const free = await freePorts(DEFAULT_PORT, PORTS);
    throw new UsageError(
      `Port ${busy} is in use on this machine. ${free} to ${free + PORTS - 1} are free.`,
    );
  };
  const suggested =
    answers.terminal === null
      ? DEFAULT_PORT
      : await freePorts(DEFAULT_PORT, PORTS);
  return answers.read({
    name: "port",
    text: "Port for the page. Previews and published apps take the next two",
    parse,
    fallback: String(suggested),
  });
}

async function hasOwnDomain({ given, terminal }: Answers): Promise<boolean> {
  if (OWN_DOMAIN.some((name) => given(name) !== undefined)) return true;
  if (terminal === null) return false;
  return terminal.choose("Where will you open it?", [
    { value: false, label: "On this machine" },
    {
      value: true,
      label: "At your own domains, with a proxy of yours in front",
    },
  ]);
}

async function askPlaces(answers: Answers): Promise<Places> {
  const ports = await askPorts(answers);
  if (!(await hasOwnDomain(answers))) {
    return {
      ports,
      pageUrl: `http://chatkiln.localhost:${ports.page}`,
      previewUrl: `http://preview.chatkiln.localhost:${ports.preview}`,
      appsUrl: `http://apps.localhost:${ports.apps}`,
      needsProxy: false,
    };
  }
  const pageUrl = await answers.read({
    name: "page-url",
    text: "Address of the page, such as https://build.example.com",
    parse: parseOrigin,
  });
  const previewUrl = await answers.read({
    name: "preview-url",
    text: "Previews get names below, such as https://example-previews.com",
    parse: parseOrigin,
  });
  const appsUrl = await answers.read({
    name: "apps-url",
    text: "Published apps get names below, such as https://example-apps.com",
    parse: parseOrigin,
  });
  const hosts = [pageUrl, previewUrl, appsUrl].map((url) => new URL(url).host);
  if (new Set(hosts).size < hosts.length) {
    throw new UsageError(
      `Use three different names: ${DOCS}/configuration.md#your-own-domain`,
    );
  }
  return { ports, pageUrl, previewUrl, appsUrl, needsProxy: true };
}

async function collect(given: Given, terminal: Terminal | null) {
  const { engine, compose, hasGvisor } = await requireDocker();
  print(`Found Docker ${engine} with Compose ${compose}.\n`);
  const folder =
    given.folder === undefined && terminal !== null
      ? await terminal.ask("Folder to make", parseNewFolder, NAME)
      : await parseNewFolder(given.folder ?? NAME);
  const socket = givenSocket();
  const answers = answersFrom(given, terminal);
  const places = await askPlaces(answers);
  const isolation = await askIsolation(answers, hasGvisor);
  const model = await askModel(answers, !given.switches.has("no-key-check"));
  return { folder, places, isolation, model, socket };
}

function printEnd(folder: string, { ports, pageUrl, ...places }: Places) {
  const at = quoted(relative(process.cwd(), folder) || ".");
  print(`\nchatkiln runs, from ${folder}.\n`);
  if (places.needsProxy) {
    print("Point your proxy at it, then open the page:");
    print(`  ${pageUrl}  ->  127.0.0.1:${ports.page}`);
    print(`  names below ${places.previewUrl}  ->  127.0.0.1:${ports.preview}`);
    print(`  names below ${places.appsUrl}  ->  127.0.0.1:${ports.apps}`);
    print(`  ${DOCS}/configuration.md#your-own-domain\n`);
  } else {
    print(`  Open  ${pageUrl}\n`);
  }
  print("The password is in the .env of that folder. Show it now:\n");
  print(`  grep BUILDER_PASSWORD ${at}/.env\n`);
  print(`Stop it, keeping everything:  ${COMMAND} stop ${at}`);
  print(`Remove it with all its data:  ${COMMAND} uninstall ${at}`);
}

export async function setup(args: string[]): Promise<void> {
  const given = await readGiven(args);
  if (given.switches.has("help")) return print(SETUP_USAGE);
  const asks = !given.switches.has("yes");
  if (asks && !process.stdin.isTTY) {
    throw new UsageError(
      `There is no terminal to ask in. Add --yes to take the defaults for what you leave out.\n\n${SETUP_USAGE}`,
    );
  }
  const terminal = asks ? openTerminal() : null;
  const plan = await collect(given, terminal).finally(() => terminal?.close());
  const { folder } = plan;
  const project = newProject(folder);
  await writeFolder(folder, project, envText({ ...plan, project }));
  print(`\nWrote ${folder}. Starting, which downloads about 550 MB once.`);
  if (await startStack(folder)) return printEnd(folder, plan.places);
  throw startProblem(folder);
}
