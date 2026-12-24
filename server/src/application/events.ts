import type { AppEvent } from "chatkiln";

type Listener = (event: AppEvent) => void;

/** Tells the open pages of an app what happens to it. */
export class Events {
  readonly #listeners = new Map<string, Set<Listener>>();

  listen(app: string, listener: Listener): () => void {
    const listeners = this.#listeners.get(app) ?? new Set();
    this.#listeners.set(app, listeners.add(listener));
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#listeners.delete(app);
    };
  }

  send(app: string, event: AppEvent): void {
    for (const listener of this.#listeners.get(app) ?? []) listener(event);
  }
}
