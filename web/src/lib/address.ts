import { useSyncExternalStore } from "react";

/** What a page address can say after `?`. */
export const PARAM = {
  publish: "publish",
  versions: "versions",
  rename: "rename",
  remove: "delete",
  /** Which half a narrow screen shows. */
  view: "view",
} as const;
type Param = (typeof PARAM)[keyof typeof PARAM];

const APP_PATH = /^\/apps\/([0-9a-f]+)$/;
const CHANGED = "addresschange";

export const appPath = (id: string) => `/apps/${id}`;
export const HOME_PATH = "/";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(CHANGED, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(CHANGED, listener);
  };
}

export function useAddress() {
  const href = useSyncExternalStore(subscribe, () => window.location.href);
  const { pathname, searchParams } = new URL(href);
  return {
    app: APP_PATH.exec(pathname)?.[1] ?? null,
    has: (param: Param) => searchParams.has(param),
    valueOf: (param: Param) => searchParams.get(param),
  };
}

const announce = () => window.dispatchEvent(new Event(CHANGED));

export function go(path: string): void {
  window.history.pushState(null, "", path);
  announce();
}

export function open(param: Param): void {
  const url = new URL(window.location.href);
  url.searchParams.set(param, "");
  window.history.pushState({ opened: param }, "", url);
  announce();
}

/** Goes back when the page itself opened it, so Back never opens it again. */
export function close(param: Param): void {
  if (window.history.state?.opened === param) {
    window.history.back();
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.delete(param);
  window.history.replaceState(null, "", url);
  announce();
}

export function show(param: Param, value: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set(param, value);
  window.history.replaceState(window.history.state, "", url);
  announce();
}
