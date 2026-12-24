import type { AgentTool, PublishFailure, TurnFailure } from "chatkiln";

export const TURN_FAILURE_TEXT: Record<TurnFailure, string> = {
  model_unavailable: "The model did not answer. Try again in a moment.",
  model_refused: "The model declined this request.",
  spending_limit_reached: "The model's spending limit is reached.",
  workspace_unavailable: "The workspace stopped. Try again.",
  limit_reached: "This took too long, so it was ended. Ask for a smaller step.",
  going_in_circles: "It got stuck. Say it in another way.",
  server_error: "Something went wrong on the server. Try again.",
};

export const PUBLISH_FAILURE_TEXT: Record<PublishFailure, string> = {
  build_failed: "The app could not be built.",
  did_not_start: "The app was built but did not start.",
  database_change_failed: "The database change failed, and nothing was kept.",
  hosting_unavailable: "The deployment server did not finish this.",
  interrupted: "The server stopped while it was publishing.",
};

export const STEP_TEXT: Record<AgentTool, string> = {
  list_files: "Look around",
  read_file: "Read",
  write_file: "Write",
  edit_file: "Edit",
  delete_file: "Delete",
  search: "Search for",
  check: "Check the app",
  name_app: "Name it",
};

const clock = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

export const timeText = (at: string) => clock.format(new Date(at));
