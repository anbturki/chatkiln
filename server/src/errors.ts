import type { ErrorCode } from "chatkiln";
import { HTTP_STATUS } from "./constants.ts";

const PROBLEMS: Record<ErrorCode, { status: number; detail: string }> = {
  invalid_request: {
    status: HTTP_STATUS.badRequest,
    detail: "The request is not valid",
  },
  unauthorized: { status: HTTP_STATUS.unauthorized, detail: "Sign in first" },
  wrong_password: {
    status: HTTP_STATUS.forbidden,
    detail: "That is not the password",
  },
  too_many_attempts: {
    status: HTTP_STATUS.tooMany,
    detail: "Too many wrong passwords. Try again in a minute",
  },
  not_found: { status: HTTP_STATUS.notFound, detail: "No such address" },
  app_not_found: { status: HTTP_STATUS.notFound, detail: "No such app" },
  version_not_found: {
    status: HTTP_STATUS.notFound,
    detail: "The app has no such version",
  },
  nothing_to_publish: {
    status: HTTP_STATUS.conflict,
    detail: "The app has no version yet",
  },
  turn_running: {
    status: HTTP_STATUS.conflict,
    detail: "The app is being changed. Wait for it, or stop it",
  },
  publish_running: {
    status: HTTP_STATUS.conflict,
    detail: "The app is being published",
  },
  database_required: {
    status: HTTP_STATUS.conflict,
    detail:
      "The app keeps data, and this server has no free database for it. Add one to the server's settings",
  },
  migration_changed: {
    status: HTTP_STATUS.conflict,
    detail:
      "A database change that already ran was edited or removed. Ask for it to be put back, with a new change after it",
  },
  review_outdated: {
    status: HTTP_STATUS.conflict,
    detail: "The database change is not the one you reviewed. Review it again",
  },
  review_required: {
    status: HTTP_STATUS.conflict,
    detail: "The version changes the database. Review the change first",
  },
  body_too_large: {
    status: HTTP_STATUS.tooLarge,
    detail: "The body is too large",
  },
  workspace_unavailable: {
    status: HTTP_STATUS.unavailable,
    detail: "The preview could not be started. The server's log says why",
  },
  hosting_unavailable: {
    status: HTTP_STATUS.unavailable,
    detail: "The deployment server did not do this. The server's log says why",
  },
  database_unavailable: {
    status: HTTP_STATUS.unavailable,
    detail: "The database server did not do this. The server's log says why",
  },
  unavailable: {
    status: HTTP_STATUS.unavailable,
    detail: "The server could not do this now",
  },
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, detail?: string, options?: ErrorOptions) {
    super(detail ?? PROBLEMS[code].detail, options);
    this.name = "AppError";
    this.code = code;
    this.status = PROBLEMS[code].status;
  }
}

/** The refusal to show for any failure; what is not ours is said to be `unavailable`. */
export function appErrorOf(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError("unavailable", undefined, { cause: error });
}

/** Calls another server, and names its failures with one of our own codes. */
export async function naming<T>(
  code: ErrorCode,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(code, undefined, { cause: error });
  }
}

/** RFC 9457. */
export function problemOf(error: AppError): string {
  return JSON.stringify({
    type: "about:blank",
    title: error.code,
    status: error.status,
    code: error.code,
    detail: error.message,
  });
}
