/**
 * Stands in for a model, so the quickstart and the tests need no account. It
 * speaks the Chat Completions format, runs no model and costs nothing.
 *
 * It knows a few requests: a first one makes a task list; "heading: ..."
 * changes its heading; one that mentions notes makes a page that keeps them in
 * Postgres; "write <path>:" followed by a file writes that file.
 */
import { createServer } from "node:http";
import { text } from "node:stream/consumers";

const PORT = 9000;
const PAUSE_MS = 25;
const PERSON = "The person says:\n";

interface Call {
  readonly name: string;
  readonly input: Readonly<Record<string, unknown>>;
}

interface Script {
  /** Each entry is one answer with tool calls. */
  readonly calls: readonly (readonly Call[])[];
  readonly answer: string;
}

interface ChatMessage {
  readonly role: string;
  readonly content?: string | null;
}

interface ChatRequest {
  readonly model: string;
  readonly messages: readonly ChatMessage[];
}

const write = (path: string, content: string): Call => ({
  name: "write_file",
  input: { path, content },
});
const check: Call = { name: "check", input: {} };

const tasksPage = (
  heading: string,
) => `import { TaskList } from "@/components/task-list";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 p-6">
      <h1 className="text-3xl font-semibold tracking-tight">${heading}</h1>
      <TaskList />
    </main>
  );
}
`;

const TASK_LIST = `"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

const SAMPLE_TASKS = ["Buy bread", "Call the garage", "Water the plants"];

interface Task {
  id: number;
  title: string;
  done: boolean;
}

export function TaskList() {
  const [tasks, setTasks] = useState<Task[]>(
    SAMPLE_TASKS.map((title, id) => ({ id, title, done: false })),
  );
  const [title, setTitle] = useState("");

  function add(event: React.FormEvent) {
    event.preventDefault();
    if (title.trim() === "") return;
    setTasks([...tasks, { id: Date.now(), title: title.trim(), done: false }]);
    setTitle("");
  }

  function toggle(id: number) {
    setTasks(
      tasks.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task,
      ),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} className="flex gap-2">
        <Input
          aria-label="New task"
          placeholder="What needs doing?"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Button type="submit">Add</Button>
      </form>
      <ul className="flex flex-col gap-1">
        {tasks.map((task) => (
          <li key={task.id}>
            <label className="flex items-center gap-3 rounded-md p-2 hover:bg-muted">
              <Checkbox
                checked={task.done}
                onCheckedChange={() => toggle(task.id)}
              />
              <span className={task.done ? "text-muted-foreground line-through" : ""}>
                {task.title}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
`;

const NOTES_TABLE = `create table notes (
  id bigint generated always as identity primary key,
  body text not null,
  created_at timestamptz not null default now()
);
`;

const NOTES_PAGE = `import { revalidatePath } from "next/cache";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { query } from "@/lib/db";

const MAX_LENGTH = 200;

async function addNote(form: FormData) {
  "use server";
  const body = String(form.get("body") ?? "").trim();
  if (body === "" || body.length > MAX_LENGTH) return;
  await query("insert into notes (body) values ($1)", [body]);
  revalidatePath("/");
}

export default async function HomePage() {
  const notes = await query<{ id: string; body: string }>(
    "select id::text, body from notes order by id desc limit 50",
  );
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 p-6">
      <h1 className="text-3xl font-semibold tracking-tight">Notes</h1>
      <form action={addNote} className="flex gap-2">
        <Input name="body" aria-label="Note" placeholder="Write a note" maxLength={MAX_LENGTH} required />
        <Button type="submit">Keep</Button>
      </form>
      {notes.length === 0 ? (
        <p className="text-muted-foreground">No notes yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {notes.map((note) => (
            <li key={note.id} className="rounded-md bg-muted p-3">{note.body}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
`;

const TASKS: Script = {
  calls: [
    [{ name: "name_app", input: { name: "Task list" } }],
    [
      write("components/task-list.tsx", TASK_LIST),
      write("app/page.tsx", tasksPage("Today")),
    ],
    [check],
  ],
  answer:
    "Your task list is ready: you can add tasks and tick them off. It forgets them when the page is closed. This came from a fixed script, not from a model.",
};

const NOTES: Script = {
  calls: [
    [{ name: "name_app", input: { name: "Notes" } }],
    [
      write("db/migrations/0001_notes.sql", NOTES_TABLE),
      write("app/page.tsx", NOTES_PAGE),
    ],
    [check],
  ],
  answer:
    "You can now write notes, and they are kept. Anyone who opens the app sees them all, because it has no sign-in.",
};

const newHeading = (heading: string): Script => ({
  calls: [
    [{ name: "read_file", input: { path: "app/page.tsx" } }],
    [write("app/page.tsx", tasksPage(heading.replace(/[<>{}]/g, "")))],
    [check],
  ],
  answer: `The heading now says "${heading}".`,
});

function scriptFor(request: string): Script {
  const file = /^write ([^\s:]+):\n([\s\S]*)$/i.exec(request);
  if (file) {
    const [, path = "", content = ""] = file;
    return { calls: [[write(path, content)]], answer: `Wrote ${path}.` };
  }
  const heading = /heading: *(.+)/i.exec(request)?.[1];
  if (heading) return newHeading(heading);
  return /\bnotes?\b/i.test(request) ? NOTES : TASKS;
}

function replyTo({ messages }: ChatRequest) {
  const asked = messages.findLastIndex(
    ({ role, content }) => role === "user" && content?.includes(PERSON),
  );
  const request = messages[asked]?.content?.split(PERSON).at(-1) ?? "";
  const script = scriptFor(request.trim());
  const later = messages.slice(asked + 1);
  const round = later.filter(({ role }) => role === "assistant").length;
  const calls = script.calls[round] ?? [];
  return { calls, answer: calls.length > 0 ? "" : script.answer };
}

function chunksOf(request: ChatRequest): object[] {
  const { calls, answer } = replyTo(request);
  const chunk = (delta: object, finish_reason: string | null = null) => ({
    id: "scripted",
    object: "chat.completion.chunk",
    created: 1,
    model: request.model,
    choices: [{ index: 0, delta, finish_reason }],
  });
  const words = answer.split(/(?<= )/).filter((word) => word !== "");
  const usage = {
    prompt_tokens: 100,
    completion_tokens: 20,
    total_tokens: 120,
  };
  return [
    chunk({ role: "assistant", content: "" }),
    ...words.map((content) => chunk({ content })),
    ...calls.map(({ name, input }, index) =>
      chunk({
        tool_calls: [
          {
            index,
            id: `call_${request.messages.length}_${index}`,
            type: "function",
            function: { name, arguments: JSON.stringify(input) },
          },
        ],
      }),
    ),
    chunk({}, calls.length > 0 ? "tool_calls" : "stop"),
    { ...chunk({}), choices: [], usage },
  ];
}

createServer(async (request, response) => {
  const body = await text(request);
  if (request.method !== "POST") {
    response.end("ok");
    return;
  }
  response.writeHead(200, { "content-type": "text/event-stream" });
  for (const chunk of chunksOf(JSON.parse(body))) {
    response.write(`data: ${JSON.stringify(chunk)}\n\n`);
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  response.end("data: [DONE]\n\n");
}).listen(PORT);
