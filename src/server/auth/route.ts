import { DrizzleQueryError } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { type AuthContext, getAuthContext } from "./context";

/** route.ts에서 쓴다. 예상하지 못한 오류는 내용을 숨기고 500으로 답한다. */
export function authRoute(
  handle: (
    request: NextRequest,
    context: AuthContext,
  ) => Response | Promise<Response>,
) {
  return async (request: NextRequest): Promise<Response> => {
    try {
      return await handle(request, getAuthContext());
    } catch (error) {
      console.error("요청을 처리하지 못했습니다.", describeError(error));
      return Response.json(
        { error: "잠시 후 다시 시도해 주세요." },
        { status: 500 },
      );
    }
  };
}

/** Drizzle 오류의 메시지에는 쿼리에 넣은 값이 들어 있어 DB 오류 코드만 남긴다. */
export function describeError(error: unknown): string {
  if (error instanceof DrizzleQueryError) {
    const code = (error.cause as { code?: unknown } | undefined)?.code;
    return `DB 오류 ${typeof code === "string" ? code : ""}`.trim();
  }
  return error instanceof Error ? error.message : "알 수 없는 오류";
}
