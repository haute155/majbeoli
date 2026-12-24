import { cookies } from "next/headers";
import { getAuthContext } from "./context";
import { sessionCookieName } from "./handlers";
import { type CurrentUser, readSession } from "./sessions";

/** 화면(서버 컴포넌트)에서 로그인한 사용자를 읽는다. API는 withUser를 쓴다. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const cookieStore = await cookies();
  const context = getAuthContext();
  return readSession(
    context,
    cookieStore.get(sessionCookieName(context))?.value,
  );
}
