import { type App, type AppEvent, EVENT, type Turn } from "chatkiln";
import { useEffect, useState } from "react";
import { api, eventsPath, isNoSuchApp } from "./api.ts";

export interface LiveApp {
  readonly app: App | null;
  readonly turns: readonly Turn[];
  /** What the model is writing now. */
  readonly text: string;
  readonly isGone: boolean;
}

const EMPTY: LiveApp = { app: null, turns: [], text: "", isGone: false };

function withTurn(turns: readonly Turn[], turn: Turn): readonly Turn[] {
  const others = turns.filter(({ number }) => number !== turn.number);
  return [...others, turn].sort((a, b) => a.number - b.number);
}

function after(state: LiveApp, event: AppEvent): LiveApp {
  switch (event.type) {
    case EVENT.app:
      return { ...state, app: event.app };
    case EVENT.turn:
      return { ...state, turns: withTurn(state.turns, event.turn), text: "" };
    case EVENT.text:
      return { ...state, text: event.text };
    case EVENT.removed:
      return { ...state, isGone: true };
  }
}

/** Follows an app. The browser connects again by itself, and is then told everything anew. */
export function useApp(id: string): LiveApp {
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    setState(EMPTY);
    const source = new EventSource(eventsPath(id));
    source.onmessage = ({ data }) => {
      const event = JSON.parse(data) as AppEvent;
      setState((current) => after(current, event));
    };
    source.onerror = async () => {
      if (source.readyState !== EventSource.CLOSED) return;
      const error = await api.getApp(id).then(
        () => null,
        (failure: unknown) => failure,
      );
      if (isNoSuchApp(error)) setState((now) => ({ ...now, isGone: true }));
      else window.location.reload();
    };
    return () => source.close();
  }, [id]);

  return state;
}
