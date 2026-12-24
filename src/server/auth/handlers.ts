import { randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import type { AuthContext } from "./context";
import { normalizeEmail } from "./email";
import { describeError } from "./errors";
import {
  createSession,
  type CurrentUser,
  deleteSession,
  readSession,
  SESSION_SECONDS,
} from "./sessions";
import {
  createLocalUser,
  EmailInUseError,
  findLocalUser,
  findOrCreateGoogleUser,
} from "./users";

type CookieContext = Pick<AuthContext, "secureCookies">;

/** __Host-가 붙은 쿠키는 다른 하위 도메인이 덮어쓸 수 없다. HTTPS에서만 쓸 수 있다. */
export const sessionCookieName = ({ secureCookies }: CookieContext) =>
  secureCookies ? "__Host-session" : "session";

/** 다른 하위 도메인이 심은 쿠키로 남의 계정에 로그인되지 않게 세션 쿠키와 똑같이 보호한다. */
export const googleCookieName = ({ secureCookies }: CookieContext) =>
  secureCookies ? "__Host-google_login" : "google_login";

const cookieOptions = ({ secureCookies }: CookieContext) => ({
  httpOnly: true,
  secure: secureCookies,
  // strict로 하면 구글에서 돌아오는 요청에 쿠키가 빠진다.
  sameSite: "lax" as const,
  path: "/",
});

const errorResponse = (status: number, message: string) =>
  NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );

const sessionToken = (request: NextRequest, context: CookieContext) =>
  request.cookies.get(sessionCookieName(context))?.value;

/** Next.js는 route.ts의 출처를 검사하지 않는다. 다른 사이트가 보낸 변경 요청은 직접 막아야 한다. */
export function rejectForeignOrigin(
  request: NextRequest,
  { origin }: Pick<AuthContext, "origin">,
): NextResponse | null {
  return request.headers.get("origin") === origin
    ? null
    : errorResponse(403, "허용하지 않는 요청입니다.");
}

/** 새 세션을 만들고 이 브라우저의 이전 세션은 끝낸다. */
async function startSession(
  request: NextRequest,
  context: AuthContext,
  userId: string,
  response: NextResponse,
): Promise<NextResponse> {
  await deleteSession(context, sessionToken(request, context));
  response.cookies.set(
    sessionCookieName(context),
    await createSession(context, userId),
    { ...cookieOptions(context), maxAge: SESSION_SECONDS },
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}

async function readCredentials(
  request: NextRequest,
): Promise<{ email: string; password: string } | null> {
  const body: unknown = await request.json().catch(() => null);
  const { email, password } = (body ?? {}) as Record<string, unknown>;
  const normalized = normalizeEmail(email);
  if (!normalized || typeof password !== "string") return null;
  if (password.length < 8 || password.length > 128) return null;
  return { email: normalized, password };
}

const INVALID_CREDENTIALS =
  "이메일 형식과 비밀번호 길이(8~128자)를 확인해 주세요.";

export async function signUp(request: NextRequest, context: AuthContext) {
  if (!context.localLogin) return errorResponse(404, "없는 주소입니다.");
  const rejected = rejectForeignOrigin(request, context);
  if (rejected) return rejected;
  const credentials = await readCredentials(request);
  if (!credentials) return errorResponse(422, INVALID_CREDENTIALS);
  try {
    const userId = await createLocalUser(context, credentials);
    const response = NextResponse.json({ id: userId }, { status: 201 });
    return await startSession(request, context, userId, response);
  } catch (error) {
    if (!(error instanceof EmailInUseError)) throw error;
    return errorResponse(409, error.message);
  }
}

export async function logIn(request: NextRequest, context: AuthContext) {
  if (!context.localLogin) return errorResponse(404, "없는 주소입니다.");
  const rejected = rejectForeignOrigin(request, context);
  if (rejected) return rejected;
  const credentials = await readCredentials(request);
  if (!credentials) return errorResponse(422, INVALID_CREDENTIALS);
  const userId = await findLocalUser(context, credentials);
  if (!userId) {
    return errorResponse(401, "이메일 또는 비밀번호가 맞지 않습니다.");
  }
  const response = NextResponse.json({ id: userId });
  return startSession(request, context, userId, response);
}

/** 구글로 보내면서 state와 nonce를 이 브라우저의 쿠키에 남긴다. 돌아왔을 때 대조한다. */
export function startGoogleLogin(context: AuthContext): NextResponse {
  if (!context.google) {
    return errorResponse(404, "구글 로그인이 설정되지 않았습니다.");
  }
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const response = NextResponse.redirect(
    context.google.authorizationUrl({ state, nonce }),
  );
  response.cookies.set(googleCookieName(context), `${state}.${nonce}`, {
    ...cookieOptions(context),
    maxAge: 10 * 60,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function finishGoogleLogin(
  request: NextRequest,
  context: AuthContext,
): Promise<NextResponse> {
  if (!context.google) {
    return errorResponse(404, "구글 로그인이 설정되지 않았습니다.");
  }
  const redirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, context.origin), 303);
    // 성공하든 실패하든 한 번만 쓴다.
    response.cookies.set(googleCookieName(context), "", {
      ...cookieOptions(context),
      maxAge: 0,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  const params = request.nextUrl.searchParams;
  const [state, nonce] =
    request.cookies.get(googleCookieName(context))?.value.split(".") ?? [];
  if (!state || !nonce || params.get("state") !== state) {
    return redirect("/login?error=google");
  }
  if (params.get("error") === "access_denied") return redirect("/login");
  const code = params.get("code");
  if (!code) return redirect("/login?error=google");

  let identity;
  try {
    identity = await context.google.exchangeCode(code, nonce);
  } catch (error) {
    console.error(describeError(error));
    return redirect("/login?error=google");
  }
  try {
    const userId = await findOrCreateGoogleUser(context, identity);
    return await startSession(request, context, userId, redirect("/"));
  } catch (error) {
    if (error instanceof EmailInUseError) return redirect("/login?error=email");
    // 구글에서 돌아온 브라우저 화면이므로 JSON 대신 로그인 화면으로 보낸다.
    console.error("구글 로그인을 저장하지 못했습니다.", describeError(error));
    return redirect("/login?error=google");
  }
}

// ---- 로그아웃과 401 ----

export async function logOut(request: NextRequest, context: AuthContext) {
  const rejected = rejectForeignOrigin(request, context);
  if (rejected) return rejected;
  // 쿠키만 지우면 복사해 둔 토큰으로 계속 접속할 수 있으므로 DB에서 먼저 지운다.
  await deleteSession(context, sessionToken(request, context));
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(sessionCookieName(context), "", {
    ...cookieOptions(context),
    maxAge: 0,
  });
  return response;
}

/**
 * 로그인이 필요한 API는 모두 이 함수를 거친다. 로그인하지 않았으면 401을 돌려준다.
 * 값을 바꾸는 요청이면 출처도 확인한다. 가계부 접근 권한은 확인하지 않는다.
 */
export async function withUser(
  request: NextRequest,
  context: AuthContext,
  handle: (user: CurrentUser) => Response | Promise<Response>,
): Promise<Response> {
  if (!["GET", "HEAD"].includes(request.method)) {
    const rejected = rejectForeignOrigin(request, context);
    if (rejected) return rejected;
  }
  const user = await readSession(context, sessionToken(request, context));
  return user ? handle(user) : errorResponse(401, "로그인이 필요합니다.");
}
