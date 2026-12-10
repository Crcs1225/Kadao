import { describeError, UNKNOWN_ERROR } from "@kadao/core";
import { ConvexError } from "convex/values";

/** A message written for the user (client-side checks such as file type or size), shown as is. */
export class UserFacingError extends Error {}

/** The message for a backend error code (for codes a query returns rather than throws). */
export const messageForCode = (code: string) => describeError(code);

/** What to show for anything a Convex call or a form threw. The sentences are in packages/core errors.ts. */
export function errorText(e: unknown): string {
  if (e instanceof ConvexError) return describeError(e.data);
  if (e instanceof UserFacingError || (e instanceof Error && e.message.startsWith("Enter "))) return e.message;
  return UNKNOWN_ERROR;
}
