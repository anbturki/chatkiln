# Configuration

Settings are read from `.env` beside `compose.yaml`, in the folder that `npx chatkiln@next setup` made. After a change, run `npx chatkiln@next start` with that folder, or `docker compose up -d --wait` in a clone.

## The model

| Setting | Means |
|---|---|
| `MODEL_NAME` | The provider's name for the model. Empty: the scripted stand-in |
| `MODEL_PROVIDER` | `anthropic`, `openai` or `openai-compatible` |
| `MODEL_PROVIDER_KEY` | The provider's key. It is kept, encrypted, by the gateway alone |
| `MODEL_PROVIDER_URL` | Needed for `openai-compatible`, such as `https://models.example.com/v1` |
| `MODEL_MONTHLY_USD` | Stops the model when this much was spent in a month |
| `MODELS_PRIVATE_ORIGINS` | The gateway refuses private addresses. List the origin of a model server on your own network here |
| `BUILDER_MAX_OUTPUT_TOKENS` | The longest single answer. `16000` |

## Limits

| Setting | Default | Means |
|---|---|---|
| `BUILDER_TURN_MINUTES` | `15` | The longest one request may take |
| `BUILDER_TURN_MODEL_CALLS` | `40` | Calls to the model for one request |
| `BUILDER_TURN_TOKENS` | `2000000` | Tokens for one request, read and written |
| `BUILDER_MAX_WORKSPACES` | `4` | Apps that are open at once |
| `BUILDER_WORKSPACE_MEMORY_MB` | `3072` | The most memory of one workspace. An app with a database needs about 2 GB while its first page is made, and is stopped at the limit. `SANDBOX_MAX_MEMORY_MB` must allow it |
| `BUILDER_WORKSPACE_IDLE_SECONDS` | `1800` | A workspace nobody looks at is put away after this long |
| `BUILDER_KEEP_VERSIONS` | `50` | Versions kept for each app. The published one is always kept |
| `BUILDER_SESSION_DAYS` | `30` | How long you stay signed in |
| `DEPLOY_MAX_RUNNING`, `DEPLOY_IDLE_SECONDS`, `DEPLOY_APP_MEMORY_MB`, `DEPLOY_BUILD_MEMORY_MB` | | Limits of published apps, described in [shipnook's settings](https://github.com/anbturki/shipnook/blob/main/docs/configuration.md) |

## Access

| Setting | Means |
|---|---|
| `BUILDER_PASSWORD` | What you sign in with, 12 characters or more. A change signs everybody out |
| `BUILDER_API_KEY` | For programs, 32 characters or more. Empty: no program gets in |
| `ISOLATION` | `gvisor` or `container`. See [What keeps apps apart](../README.md#what-keeps-apps-apart) |

## Places

| Setting | Default |
|---|---|
| `BUILDER_PORT`, `PREVIEW_PORT`, `APPS_PORT` | `3450`, `3451`, `3452`, on `127.0.0.1` only |
| `BUILDER_URL` | `http://chatkiln.localhost:3450` |
| `BUILDER_PREVIEW_URL` | `http://preview.chatkiln.localhost:3451`. Each preview has a name below it |
| `DEPLOY_BASE_URL` | `http://apps.localhost:3452`. Each published app has a name below it |
| `INSTALL` | `chatkiln`, and a name of its own from the setup. Tells two installs on one Docker host apart |
| `SANDBOX_NETWORK_POOL`, `DEPLOY_NETWORK_POOL` | `10.213.0.0/16`, `10.214.0.0/16`. Private ranges that nothing else on the host uses |

## Your own domain

The page works at `BUILDER_URL` and nowhere else. Put a proxy with certificates in front of the three ports:

```sh
BUILDER_URL=https://build.example.com
BUILDER_PREVIEW_URL=https://example-previews.com
DEPLOY_BASE_URL=https://example-apps.com
```

| Name | Goes to |
|---|---|
| `build.example.com` | `127.0.0.1:3450` |
| `*.example-previews.com` | `127.0.0.1:3451` |
| `*.example-apps.com` | `127.0.0.1:3452` |

- The proxy must pass the `Host` header on as it is, pass WebSockets on, and not hold answers back: the chat is a stream.
- Previews and published apps each need a domain of their own, on which nothing else runs, and other than the page's. Scripts of an app can set cookies for the whole domain it is on, and so disturb every other site there.
- The page shows a preview in a frame, with a partitioned cookie over HTTPS. Old browsers do not have those: use a current one.
- Let the proxy pass request headers of up to 1 MB on to the page. An app can fill the page's cookies, and the server clears them only when the request reaches it.
- Limit `POST /v1/session` for each address in the proxy. Without that, a stranger can keep sign-in locked with ten wrong passwords a minute.
- Both rows with a `*` need a wildcard certificate.

## Databases

`BUILDER_DATABASES` is a list of the databases that apps can get. `compose.database.yaml` sets it to one. Each is a [pgorchard](https://github.com/anbturki/pgorchard) server with a Postgres database of its own behind it:

```json
[
  {
    "name": "first",
    "url": "http://databases:3920",
    "key": "the admin key of that pgorchard server",
    "appUrl": "postgres://app:password@app-postgres:5432/app"
  }
]
```

- `appUrl` is what the published app signs in with. Use a role that cannot change tables: [deploy/app-database.sql](../deploy/app-database.sql) shows one.
- The deployment server has to offer the host and port in `appUrl`: list them in `DEPLOY_SERVICES` of `deploy`, `deploy-driver` and `deploy-gate`, and put the gate on a network that reaches them.
- An app takes the first database that no app had before, when you first review its change, and keeps it. A name whose app was deleted is not given out again. Empty that database yourself and add it under a new name to use it once more.
- Do not run migrations on such a database by other means: the builder compares what ran there with the app's files.
