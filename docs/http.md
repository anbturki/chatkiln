# HTTP

Every path begins with `/v1`. Send `authorization: Bearer $BUILDER_API_KEY`. The page itself uses a cookie, which works for requests from that page only.

Bodies and answers are JSON. A refusal is a [problem document](https://www.rfc-editor.org/rfc/rfc9457) with a `code` that does not change:

```json
{ "type": "about:blank", "title": "turn_running", "status": 409, "code": "turn_running", "detail": "The app is being changed. Wait for it, or stop it" }
```

| Call | Does |
|---|---|
| `GET /info` | The model, whether it is the scripted stand-in, and whether there are databases |
| `POST /apps` | Makes an app from `{"request": "..."}` and starts the first turn |
| `GET /apps?limit=&cursor=` | A page of apps, `{"data": [...], "nextCursor": "..."}`. `null` ends the list |
| `GET /apps/{id}` | The app, its versions, its turns and its last publish |
| `PATCH /apps/{id}` | Renames it: `{"name": "..."}` |
| `DELETE /apps/{id}` | Deletes its chat and versions and takes it offline |
| `GET /apps/{id}/events` | A stream of server-sent events. It begins with everything there is |
| `POST /apps/{id}/turns` | Asks for a change: `{"request": "..."}` |
| `POST /apps/{id}/turns/stop` | Stops the turn that runs. What it wrote is kept |
| `POST /apps/{id}/preview` | Starts the preview when needed. `url` opens it for whoever has it |
| `GET /apps/{id}/versions/{n}/source` | The files of a version, as a gzipped tar |
| `POST /apps/{id}/versions/{n}/restore` | Makes a new version with those files |
| `POST /apps/{id}/database-review` | What publishing would change in the database: `{"version": 3}`, or `{}` for the newest |
| `POST /apps/{id}/publishes` | Publishes `{"version": 3, "approval": {"proposal": "...", "checksum": "..."}}`. Both are optional; the approval is needed when the review has a proposal |
| `DELETE /apps/{id}/publication` | Takes the app offline |

`GET /healthz` needs no key.

## Events

Each event is a `data:` line with a `type`:

| `type` | Holds |
|---|---|
| `app` | `app`, whenever anything about it changed |
| `turn` | `turn`, whenever one began, took a step or ended |
| `text` | `text`, all that the model wrote so far in the answer it is writing |
| `removed` | Nothing. The app was deleted |

`answer` and `text` are plain text from a model. Show them as text, not as HTML or Markdown.

The types of all answers are in the [client](../client/src/types.ts).
