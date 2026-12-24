export const SECOND_MS = 1_000;
export const MINUTE_MS = 60 * SECOND_MS;
export const DAY_MS = 24 * 60 * MINUTE_MS;
export const MEBIBYTE = 1_048_576;

/** Where the starter image serves the app that is being made. */
export const PREVIEW_PORT = 3000;
/** The starter image's name in the sandbox and deployment servers' settings. */
export const STARTER_IMAGE = "starter";
/** The name of the stand-in that follows a fixed script instead of a model. */
export const SCRIPTED_MODEL = "scripted";
export const MIGRATIONS_FOLDER = "db/migrations/";

export const HTTP_STATUS = {
  ok: 200,
  created: 201,
  accepted: 202,
  noContent: 204,
  permanentRedirect: 308,
  badRequest: 400,
  unauthorized: 401,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  tooLarge: 413,
  tooMany: 429,
  headersTooLarge: 431,
  serverError: 500,
  badGateway: 502,
  unavailable: 503,
} as const;

export const DEFAULT_OUTPUT_TOKENS = 16_000;
