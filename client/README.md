# chatkiln

The TypeScript client for [chatkiln](https://github.com/anbturki/chatkiln), a self-hosted server on which you make, change and publish web apps by chat.

```sh
npm install chatkiln@next
```

```ts
import { createBuilderClient } from "chatkiln";

const builder = createBuilderClient({
  url: "http://127.0.0.1:3450",
  apiKey: process.env.BUILDER_API_KEY, // keep it away from browsers
});

const { id } = await builder.createApp("A page that lists my bike repairs");
const app = await builder.waitForTurn(id);
console.log(app.turns.at(-1)?.answer);

const { url } = await builder.preview(id);
await builder.publish(id);
console.log((await builder.waitForPublish(id)).url);
```

A refusal is a `ChatkilnError` with a stable `code`, such as `turn_running`. The [README](https://github.com/anbturki/chatkiln#readme) shows how to run the server.

Alpha: anything may change between versions.
