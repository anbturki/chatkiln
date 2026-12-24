import { z } from "zod";
import { MAX_NAME_LENGTH } from "../application/tools.ts";
import { AppError } from "../errors.ts";

const MAX_REQUEST = 20_000;
const DEFAULT_PAGE = 30;
const MAX_PAGE = 100;

const versionNumber = z.coerce.number().int().min(1);

export const signInSchema = z.strictObject({ password: z.string().max(1_000) });
export const requestSchema = z.strictObject({
  request: z.string().trim().min(1).max(MAX_REQUEST),
});
export const renameSchema = z.strictObject({
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
});
export const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(DEFAULT_PAGE),
  cursor: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .optional(),
});
export const versionSchema = versionNumber;
export const reviewSchema = z.strictObject({
  version: z.int().min(1).optional(),
});
export const publishSchema = z.strictObject({
  version: z.int().min(1).optional(),
  approval: z
    .strictObject({ proposal: z.string().min(1), checksum: z.string().min(1) })
    .optional(),
});

export function parseInput<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError("invalid_request", z.prettifyError(result.error));
}
