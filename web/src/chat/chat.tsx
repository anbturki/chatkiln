import type { Turn } from "chatkiln";
import { useLayoutEffect, useRef } from "react";
import { api } from "@/lib/api.ts";
import { RequestForm } from "@/request-form.tsx";
import { TurnView } from "./turn-view.tsx";

const NEAR_THE_END = 80;

interface ChatProps {
  readonly id: string;
  readonly turns: readonly Turn[];
  readonly text: string;
}

/** Stays at the newest message unless the person scrolled away from it. */
function useFollowing(...changes: unknown[]) {
  const box = useRef<HTMLDivElement>(null);
  const isFollowing = useRef(true);

  useLayoutEffect(() => {
    const list = box.current;
    if (list !== null && isFollowing.current)
      list.scrollTop = list.scrollHeight;
  }, changes);

  const onScroll = () => {
    const list = box.current;
    if (list === null) return;
    const below = list.scrollHeight - list.scrollTop - list.clientHeight;
    isFollowing.current = below < NEAR_THE_END;
  };
  return { box, onScroll };
}

function saidWhenDone(turn: Turn | undefined): string {
  if (turn === undefined || turn.status === "running") return "";
  return turn.status === "done" ? turn.answer : "";
}

export function Chat({ id, turns, text }: ChatProps) {
  const { box, onScroll } = useFollowing(turns, text);
  const last = turns.at(-1);
  const isRunning = last?.status === "running";

  return (
    <div className="flex h-full flex-col">
      <div
        ref={box}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-auto p-4"
      >
        <ol className="flex flex-col gap-6">
          {turns.map((turn) => (
            <TurnView key={turn.number} turn={turn} text={text} />
          ))}
        </ol>
      </div>
      <p role="status" className="sr-only">
        {isRunning ? "Working on it" : saidWhenDone(last)}
      </p>
      <div className="p-4 pt-0">
        <RequestForm
          label="What to change"
          placeholder="What should change?"
          button="Send"
          onSend={(request) => api.ask(id, request)}
          onStop={isRunning ? () => api.stop(id) : undefined}
        />
      </div>
    </div>
  );
}
