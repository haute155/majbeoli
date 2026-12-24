import { cookies } from "next/headers";
import { getAuthContext } from "./context";
import { describeError } from "./errors";
import { sessionCookieName } from "./handlers";
import { type CurrentUser, readSession } from "./sessions";

/** 화면(서버 컴포넌트)에서 로그인한 사용자를 읽는다. API는 withUser를 쓴다. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const cookieStore = await cookies();
  const context = getAuthContext();
  const token = cookieStore.get(sessionCookieName(context))?.value;
  try {
    return await readSession(context, token);
  } catch (error) {
    // Next.js가 원래 오류를 그대로 로그에 남기므로 쿼리 값을 뺀 새 오류로 바꾼다.
    throw new Error(`로그인을 확인하지 못했습니다. ${describeError(error)}`);
  }
}
