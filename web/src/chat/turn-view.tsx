import type { Step, Turn } from "chatkiln";
import { CheckIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { STEP_TEXT, TURN_FAILURE_TEXT } from "@/lib/words.ts";

const ICONS = {
  running: <Spinner className="size-3.5" />,
  done: <CheckIcon className="size-3.5" />,
  failed: <XIcon className="size-3.5" />,
};

const stepText = ({ tool, target }: Step) =>
  target === null ? STEP_TEXT[tool] : `${STEP_TEXT[tool]} ${target}`;

function StepLine({ step }: { step: Step }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="shrink-0">{ICONS[step.status]}</span>
      <span className="truncate">{stepText(step)}</span>
    </span>
  );
}

function Steps({ turn }: { turn: Turn }) {
  const last = turn.steps.at(-1);
  if (last === undefined) return null;
  const count = turn.steps.length;
  const isRunning = turn.status === "running";
  return (
    <details className="group text-xs text-muted-foreground">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm py-1 hover:text-foreground">
        <ChevronRightIcon className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
        {isRunning ? (
          <StepLine step={last} />
        ) : (
          `${count} ${count === 1 ? "step" : "steps"}`
        )}
      </summary>
      <ol className="flex flex-col gap-1 py-1 pl-5.5">
        {turn.steps.map((step, index) => (
          <li key={index}>
            <StepLine step={step} />
          </li>
        ))}
      </ol>
    </details>
  );
}

function Outcome({ turn }: { turn: Turn }) {
  if (turn.failure !== null) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {TURN_FAILURE_TEXT[turn.failure]}
      </p>
    );
  }
  if (turn.status !== "stopped" && turn.status !== "interrupted") return null;
  const text = turn.status === "stopped" ? "Stopped." : "The server restarted.";
  return <p className="text-sm text-muted-foreground">{text}</p>;
}

export function TurnView({ turn, text }: { turn: Turn; text: string }) {
  const isRunning = turn.status === "running";
  // Shown as text only: what a model writes must not become links, images or HTML.
  const answer = isRunning ? text : turn.answer;
  return (
    <li className="flex flex-col gap-2">
      <p
        dir="auto"
        className="ml-8 self-end rounded-md bg-secondary px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap"
      >
        <span className="sr-only">You: </span>
        {turn.request}
      </p>
      <Steps turn={turn} />
      {answer !== "" && (
        <p
          dir="auto"
          className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap"
        >
          {answer}
        </p>
      )}
      {isRunning && turn.steps.length === 0 && answer === "" && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3.5" aria-hidden="true" /> Getting started
        </p>
      )}
      <Outcome turn={turn} />
    </li>
  );
}
