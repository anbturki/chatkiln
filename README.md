# chatkiln

Make a web app by chat, on your own server. Say what you want, watch it appear beside the chat, ask for changes, and publish it with a button.

- **A live preview** of the real app, next to the chat
- **Real code**: each app is an ordinary Next.js project that you can download at every version
- **Publish to your own Docker host**, take offline, or put an earlier version back
- **A Postgres for an app that keeps data**, whose changes you read and approve before they run
- **Your choice of model**: Anthropic, OpenAI, or any server that speaks OpenAI's format, with a monthly spending limit
- **Generated code runs in containers of its own**, away from your keys, your network and your other apps

**Status: alpha.** Anything may change between versions.

**Not here yet:** several people with accounts of their own, sign-in inside the apps, npm packages of your choice, editing the code by hand, your own domain per app, and languages other than English on the page. You can write to it in any language your model knows.

**Read this first.** This stack controls a Docker engine, which is the same as root on its host, and it runs code that a model wrote. Only two parts hold the Docker socket, and neither has a network. Whoever has the password can still run programs on your host, inside the limits below. Keep it as you would keep an SSH key.

## Quickstart

You need Docker Engine 28 or later with Compose, Node.js 22 or later for the command, about 6 GB of free memory and 4 GB of disk. No account and no key: until you name a model, a fixed script answers instead of one.

```bash
npx chatkiln@next setup
```

It asks for a folder, a port, where you will open it and which model to use, and Enter takes the default of each. If your Docker has [gVisor](https://gvisor.dev) it uses that. If not, it says so and takes plain containers. Then it downloads the images, starts them, waits until all parts are healthy, and shows the address and where the password is.

It writes nothing until the last answer, and never into a folder that has files. The keys it makes are in `.env` in that folder, which only you can read and git ignores. With `--yes` it asks nothing and takes the defaults. `npx chatkiln@next setup --help` lists a flag for each answer. A JSON file can hold them too. For example:

```bash
npx chatkiln@next setup my-builder --yes --port 3460
```

Show the password, and sign in at the address, <http://chatkiln.localhost:3450> unless you changed the port. Chrome, Edge and Firefox find names below `localhost` by themselves.

```bash
grep BUILDER_PASSWORD chatkiln/.env
```

Ask for anything: the script always makes the same task list. Then ask for `heading: My day`, see the preview change, and press Publish.

## Use a real model

The setup asks for one, and asks the provider whether it takes your key: it looks the model up, which costs nothing. A script gives the key in `MODEL_PROVIDER_KEY` or in a file, never in a flag:

```bash
npx chatkiln@next setup --yes --provider anthropic --model the-name-your-provider-uses --model-key-file key.txt
```

To change it later, open `.env` in the folder, empty `COMPOSE_PROFILES` and fill in the lines below it:

```sh
COMPOSE_PROFILES=
MODEL_NAME=the-name-your-provider-uses
MODEL_PROVIDER=anthropic
MODEL_PROVIDER_KEY=...
MODEL_MONTHLY_USD=20
```

```bash
npx chatkiln@next start chatkiln
```

Take a model that is good at code and at calling tools. The spending limit needs a price the gateway knows, so it works with current models of Anthropic and OpenAI, and other models are refused while a limit is set. One request can make many calls: [docs/configuration.md](docs/configuration.md#limits) has a limit for each.

What is sent to your provider: what you write, the earlier chat of that app, and the app's files that the model reads. Nothing is sent anywhere else.

## Apps that keep data

Ask for something to be saved, and the app gets migrations for Postgres. In the preview they run on a small database inside the workspace, which is thrown away with it. To publish such an app it needs a database of its own. This gives the first one a Postgres, managed by [pgorchard](https://github.com/anbturki/pgorchard): in `.env`, take the `#` away from

```sh
COMPOSE_FILE=compose.yaml:compose.database.yaml
```

```bash
npx chatkiln@next start chatkiln
```

The Publish button then shows all of the SQL, what a trial run of it changed, and warnings. Nothing is kept until you approve it, and the model cannot do it for you. **Read the SQL**: the warnings are hints, and the trial runs on a copy without your rows, so it cannot tell which rows would be lost. A function or view that an earlier change made can do more than its name says, and calling it gives no warning: look at the change that made it. The trial itself runs on the same Postgres before you approve, for at most three minutes, and is rolled back. A hostile one could fill that Postgres's disk while it runs. A published app signs in as a role that reads and writes rows and cannot change tables.

The change runs before the new version goes online. If the build then fails, the database has the change already and the version that is online meets it. Ask for changes that the version before can live with, such as a new column with a default.

One database serves one app, also after that app is deleted, so its rows never reach another. [docs/configuration.md](docs/configuration.md#databases) shows how to add more.

## What keeps apps apart

| `ISOLATION` | What generated code talks to | Use it for |
|---|---|---|
| `gvisor` | A second kernel, written in Go, that runs as an unprivileged program | Code you do not trust fully |
| `container` | The host's kernel, behind namespaces, no capabilities and Docker's seccomp filter. A kernel bug is a way out | A try on your own machine |

Model-written code is code you do not trust fully: what a model reads can mislead it. [Install gVisor](https://gvisor.dev/docs/user_guide/install/) before you use this for more than a try. It is not a virtual machine: for people who may attack you, use a host of its own.

| Where | What generated code can reach |
|---|---|
| Preview, in its container | Nothing: no internet, no other app, none of the servers here |
| Preview, its page in your browser | What any web page can: the internet, and servers on your own network that answer to other sites |
| Build | Public addresses on ports 80 and 443. No value of the app |
| Published app | Public addresses on ports 80 and 443, and its own database if it has one |

- The model has eight tools: list, read, write, edit, delete and search the app's files, check the app, and name it. It has no shell, no network, and no way to publish, to change a live database or to see a key.
- So a misled app can send out what you type into its preview, and its own source. Type no real secrets there.
- The model's words are shown as plain text, never as links, pictures or HTML.
- A preview and a published app are other sites to your browser than the chat page. A preview is framed without the right to move the page around it.
- The key of your model provider stays in the gateway. The builder has a key of its own there, with your limit.

| Part | Does | Holds |
|---|---|---|
| `builder` | The page, the chat and the versions | the keys of the servers below; no Docker socket |
| `sandbox`, with its driver and gate | Where apps are made and previewed: [boxhatch](https://github.com/anbturki/boxhatch) | the Docker socket, in the driver, which has no network |
| `deploy`, with its driver and gate | Where apps are built and published: [shipnook](https://github.com/anbturki/shipnook) | the Docker socket, in the driver, which has no network; the apps' values |
| `models` | The way to your model: [modelwicket](https://github.com/anbturki/modelwicket) | your provider's key |

## Good to know

- **A published app is open to whoever has its address**, and it has no sign-in. Do not put private rows in one.
- Anyone with a preview's link can open it while the link lasts. Only the page gives it out.
- Four apps can be open at once. The one you left longest ago is put away, and comes back with its last version. Files are kept when a turn ends, not while it runs.
- After each change the app is checked: its types, and that each page opens. What the check finds goes back to the model up to three times. A version that still has problems is marked, and you can publish it all the same. The mark is a hint: the check runs beside the app's own code, which could fake it.
- The source you download was written by a model. Its `package.json`, lockfile and settings are always the starter's own, but read the rest before you run it on your own machine.
- An app can fill the cookies of its preview's site until the chat page does not load. The page then clears the cookies of its site and asks you to load it again and sign in.
- Deleting an app deletes its chat and versions and takes it offline. Its database stays as it is.
- There is one password. Ten wrong ones in a minute lock sign-in for that minute, for you too. Whoever is signed in stays so. When strangers can reach the page, limit `POST /v1/session` for each address in your proxy.

## Running it

- To use it from other machines you need two names and a proxy with certificates in front: [docs/configuration.md](docs/configuration.md#your-own-domain).
- The setup runs the published images, for amd64 and arm64. `BUILDER_IMAGE` and `STARTER_IMAGE` in `.env` name their version.
- After a change in `.env`, run `npx chatkiln@next start` with the folder. It keeps variables in your shell from replacing those in `.env`, which `docker compose up` does not.
- Back up the volume `data`, which has the chats and every version, and `.env`, apart from each other.
- Every setting is in [docs/configuration.md](docs/configuration.md), every call in [docs/http.md](docs/http.md).

Stop it, published apps too, and keep all data. `npx chatkiln@next start chatkiln` starts it again.

```bash
npx chatkiln@next stop chatkiln
```

This removes everything it made, with all apps and their data. It asks first; `--yes` does not.

```bash
npx chatkiln@next uninstall chatkiln
```

## Client

All that the page does, a program can do. Set `BUILDER_API_KEY` in `.env` to 32 characters or more.

```ts
import { createBuilderClient } from "chatkiln";

const builder = createBuilderClient({
  url: "http://127.0.0.1:3450",
  apiKey: "...", // keep it away from browsers
});

const { id } = await builder.createApp("A page that lists my bike repairs");
await builder.waitForTurn(id);
await builder.publish(id);
console.log((await builder.waitForPublish(id)).url);
```

## When to use something else

| Look at | When you want |
|---|---|
| [bolt.diy](https://github.com/stackblitz-labs/bolt.diy) | Many model providers and frameworks, a code editor, and apps that run in your browser instead of on a server |
| [Dyad](https://github.com/dyad-sh/dyad) | A desktop app with nothing to host |
| A coding agent in your editor | To work on code you know, with your own packages and tools |

This one fits when apps should be made, kept and published on a server of yours, with generated code held away from everything else on it.

## Development

You need [Bun](https://bun.com), Node.js 24 and Docker.

```bash
bun install
```

```bash
bun run lint && bun run typecheck && bun run build:web
```

Run it from this folder, with images built from the source. The script writes the keys to `.env`:

```bash
sh scripts/setup.sh
```

```bash
docker compose up -d --build --wait
```

Remove that again. The first line takes away the containers that Compose does not know about.

```bash
sh scripts/remove-apps.sh
```

```bash
docker compose down -v
```

This starts its own stack on ports 3455 to 3457, runs the end-to-end tests with the scripted model and removes it:

```bash
bun run test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). The project is provided as is.

Part of Duraton, a family of open source backend modules.

## License

[Apache-2.0](LICENSE). [NOTICE](NOTICE) lists what the starter app includes, and the packages are in [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES) and [image/THIRD_PARTY_LICENSES](image/THIRD_PARTY_LICENSES). The apps you make are yours; the parts they start from keep their own licenses.
