import { ChatkilnError, createBuilderClient } from "chatkiln";

export const api = createBuilderClient({ url: window.location.origin });

export const eventsPath = (id: string) => `/v1/apps/${id}/events`;
export const sourcePath = (id: string, version: number) =>
  `/v1/apps/${id}/versions/${version}/source`;

export const isSignedOut = (error: unknown) =>
  error instanceof ChatkilnError && error.code === "unauthorized";

export const isNoSuchApp = (error: unknown) =>
  error instanceof ChatkilnError && error.code === "app_not_found";

export function messageOf(error: unknown): string {
  if (error instanceof ChatkilnError) return error.message;
  return "The server cannot be reached.";
}
