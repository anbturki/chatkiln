/** `interrupted`: the server stopped while it ran. */
export const TURN_STATUSES = [
  "running",
  "done",
  "stopped",
  "failed",
  "interrupted",
] as const;
export type TurnStatus = (typeof TURN_STATUSES)[number];

export const TURN_FAILURES = [
  "model_unavailable",
  "model_refused",
  "spending_limit_reached",
  "workspace_unavailable",
  "limit_reached",
  "going_in_circles",
  "server_error",
] as const;
export type TurnFailure = (typeof TURN_FAILURES)[number];

/** What the agent can do. It has no shell, no network and no way to publish. */
export const AGENT_TOOLS = [
  "list_files",
  "read_file",
  "write_file",
  "edit_file",
  "delete_file",
  "search",
  "check",
  "name_app",
] as const;
export type AgentTool = (typeof AGENT_TOOLS)[number];

export const STEP_STATUSES = ["running", "done", "failed"] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const PUBLISH_STATUSES = ["running", "done", "failed"] as const;
export type PublishStatus = (typeof PUBLISH_STATUSES)[number];

export const PUBLISH_FAILURES = [
  "build_failed",
  "did_not_start",
  "database_change_failed",
  "hosting_unavailable",
  "interrupted",
] as const;
export type PublishFailure = (typeof PUBLISH_FAILURES)[number];

export const EVENT = {
  /** The app without its turns. */
  app: "app",
  /** One turn, whole. */
  turn: "turn",
  /** What the model has written so far of its current message. */
  text: "text",
  removed: "removed",
} as const;

export const ERROR_CODES = [
  "invalid_request",
  "unauthorized",
  "wrong_password",
  "too_many_attempts",
  "not_found",
  "app_not_found",
  "version_not_found",
  "nothing_to_publish",
  "turn_running",
  "publish_running",
  "database_required",
  "migration_changed",
  "review_outdated",
  "review_required",
  "body_too_large",
  "workspace_unavailable",
  "hosting_unavailable",
  "database_unavailable",
  "unavailable",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
