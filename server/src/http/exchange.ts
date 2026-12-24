import type { IncomingMessage, ServerResponse } from "node:http";
import { HTTP_STATUS } from "../constants.ts";
import { AppError, appErrorOf, problemOf } from "../errors.ts";

export function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
): void {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  response.end(`${JSON.stringify(body)}\n`);
}

export function sendNothing(response: ServerResponse): void {
  response.writeHead(HTTP_STATUS.noContent).end();
}

export function sendProblem(response: ServerResponse, failure: unknown): void {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  const error = appErrorOf(failure);
  response.writeHead(error.status, {
    "content-type": "application/problem+json",
    "cache-control": "no-store",
    connection: "close",
  });
  response.end(`${problemOf(error)}\n`);
}

export async function readJson(
  request: IncomingMessage,
  maxBytes: number,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) throw new AppError("body_too_large");
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AppError("invalid_request", "The body is not valid JSON");
  }
}
