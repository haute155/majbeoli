import { DrizzleQueryError } from "drizzle-orm";

/** Drizzle 오류의 메시지에는 쿼리에 넣은 값이 들어 있어 DB 오류 코드만 남긴다. */
export function describeError(error: unknown): string {
  if (error instanceof DrizzleQueryError) {
    const code = (error.cause as { code?: unknown } | undefined)?.code;
    return `DB 오류 ${typeof code === "string" ? code : ""}`.trim();
  }
  return error instanceof Error ? error.message : "알 수 없는 오류";
}
