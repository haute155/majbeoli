import type { NextRequest } from "next/server";
import { type AuthContext, getAuthContext } from "./context";
import { describeError } from "./errors";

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
