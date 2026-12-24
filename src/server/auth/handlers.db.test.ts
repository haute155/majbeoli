import { randomBytes } from "node:crypto";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, inject, it, vi } from "vitest";
import { createFieldCipher } from "../crypto/field-cipher";
import { createLookupHash } from "../crypto/lookup-hash";
import { createDatabase } from "../db/client";
import type { AuthContext } from "./context";
import { createGoogleLogin, type GoogleIdentity } from "./google";
import { finishGoogleLogin, logIn, logOut, signUp, startGoogleLogin, withUser } from "./handlers";

const { db, pool } = createDatabase(inject("testDatabaseUrl"));
const origin = "http://localhost:3100";
const real = createGoogleLogin({ clientId: "client", clientSecret: "secret", redirectUri: `${origin}/api/auth/google/callback` });
let identity: GoogleIdentity;
const exchangeCode = vi.fn(async () => identity);

const context: AuthContext = {
  db,
  cipher: createFieldCipher(`k1:${randomBytes(32).toString("base64")}`),
  lookup: createLookupHash(randomBytes(32).toString("base64")),
  origin,
  localLogin: true,
  secureCookies: false,
  google: { ...real, exchangeCode },
};
const minsu = { email: "minsu@example.com", password: "virtual-password" };

beforeEach(async () => {
  await pool.query("truncate users cascade");
  identity = { sub: "1234567890", email: "minsu@example.com" };
  exchangeCode.mockClear();
});
afterAll(() => pool.end());

function request(path: string, options: { body?: unknown; cookie?: string; origin?: string | null } = {}) {
  const headers = new Headers();
  if (options.origin !== null) headers.set("origin", options.origin ?? origin);
  if (options.cookie) headers.set("cookie", options.cookie);
  return new NextRequest(`${origin}${path}`, {
    method: options.body === undefined ? "GET" : "POST",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}
const cookieOf = (response: NextResponse, name = "session") => `${name}=${response.cookies.get(name)?.value}`;
const count = async (table: string) => Number((await pool.query(`select count(*) from ${table}`)).rows[0].count);
const me = (cookie?: string) => withUser(request("/api/auth/me", { cookie }), context, (user) => Response.json(user));

describe("개발용 로그인", () => {
  it("가입하고 로그인하면 본인 정보를 읽는다", async () => {
    const joined = await signUp(request("/", { body: minsu }), context);
    expect(joined.status).toBe(201);
    expect(joined.headers.get("set-cookie")).toMatch(/HttpOnly.*SameSite=lax/i);

    const response = await logIn(request("/", { body: { ...minsu, email: " MINSU@example.com" } }), context);
    expect(response.status).toBe(200);
    expect(await (await me(cookieOf(response))).json()).toMatchObject({ email: "minsu@example.com" });
  });

  it("없는 이메일과 틀린 비밀번호에 똑같이 답한다", async () => {
    await signUp(request("/", { body: minsu }), context);
    const wrong = await logIn(request("/", { body: { ...minsu, password: "wrong-password" } }), context);
    const missing = await logIn(request("/", { body: { ...minsu, email: "none@example.com" } }), context);
    expect([wrong.status, missing.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await missing.json());
  });

  it("같은 이메일로 동시에 가입하면 하나만 성공한다", async () => {
    const results = await Promise.all([1, 2].map(() => signUp(request("/", { body: minsu }), context)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await count("users")).toBe(1);
  });

  it("형식이 틀린 입력은 저장하지 않는다", async () => {
    for (const body of [null, {}, { ...minsu, email: "minsu" }, { ...minsu, password: "short" }, { ...minsu, password: 12345678 }]) {
      expect((await signUp(request("/", { body }), context)).status).toBe(422);
    }
    expect(await count("users")).toBe(0);
  });

  it("운영 환경에서는 가입도 로그인도 할 수 없다", async () => {
    await signUp(request("/", { body: minsu }), context);
    const production = { ...context, localLogin: false };
    expect((await signUp(request("/", { body: { ...minsu, email: "new@example.com" } }), production)).status).toBe(404);
    expect((await logIn(request("/", { body: minsu }), production)).status).toBe(404);
    expect([await count("users"), await count("sessions")]).toEqual([1, 1]);
  });

  it("다른 사이트에서 보냈거나 출처가 없는 요청은 거부한다", async () => {
    for (const from of ["https://evil.example.com", null]) {
      for (const handler of [signUp, logIn, logOut]) {
        expect((await handler(request("/", { body: minsu, origin: from }), context)).status).toBe(403);
      }
    }
    expect(await count("users")).toBe(0);
  });
});

describe("구글 로그인", () => {
  async function googleLogin(change: { state?: string; cookie?: string; query?: string } = {}) {
    const started = startGoogleLogin(context);
    const state = new URL(started.headers.get("location")!).searchParams.get("state");
    return finishGoogleLogin(
      request(`/api/auth/google/callback?state=${change.state ?? state}${change.query ?? "&code=code"}`, {
        cookie: change.cookie ?? cookieOf(started, "google_login"),
        origin: null,
      }),
      context,
    );
  }

  it("처음이면 계정을 만들고 다시 로그인하면 같은 계정을 쓴다", async () => {
    const first = await googleLogin();
    expect(first.headers.get("location")).toBe(`${origin}/`);
    const second = await googleLogin();
    const [a, b] = await Promise.all([first, second].map(async (r) => (await me(cookieOf(r))).json()));
    expect(a).toEqual(b);
    expect(a.email).toBe("minsu@example.com");
    expect(await count("users")).toBe(1);
  });

  it("첫 로그인이 동시에 두 번 와도 계정은 하나다", async () => {
    const results = await Promise.all([googleLogin(), googleLogin()]);
    expect(results.map((r) => r.headers.get("location"))).toEqual([`${origin}/`, `${origin}/`]);
    expect(await count("users")).toBe(1);
  });

  it("구글에서 이메일이 바뀌면 같은 계정의 이메일을 바꾼다", async () => {
    await googleLogin();
    identity = { ...identity, email: "minsu.new@example.com" };
    expect(await (await me(cookieOf(await googleLogin()))).json()).toMatchObject({ email: "minsu.new@example.com" });
    expect(await count("users")).toBe(1);
  });

  it("state가 다르거나 쿠키가 없으면 구글에 묻지 않고 거부한다", async () => {
    for (const change of [{ state: "other" }, { cookie: "x=y" }, { query: "" }]) {
      const response = await googleLogin(change);
      expect(response.headers.get("location")).toBe(`${origin}/login?error=google`);
      expect(response.cookies.get("session")).toBeUndefined();
    }
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it("같은 이메일의 다른 계정과 합치지 않는다", async () => {
    await signUp(request("/", { body: minsu }), context);
    const response = await googleLogin();
    expect(response.headers.get("location")).toBe(`${origin}/login?error=email`);
    expect(await count("sessions")).toBe(1);
  });

  it("구글 화면에서 취소하면 오류 없이 로그인 화면으로 돌아간다", async () => {
    const response = await googleLogin({ query: "&error=access_denied" });
    expect(response.headers.get("location")).toBe(`${origin}/login`);
    expect(response.cookies.get("google_login")?.value).toBe("");
  });

  it("바뀐 이메일을 다른 계정이 쓰고 있으면 거부하고 기존 이메일을 유지한다", async () => {
    const first = cookieOf(await googleLogin());
    await signUp(request("/", { body: { ...minsu, email: "other@example.com" } }), context);
    identity = { ...identity, email: "other@example.com" };
    expect((await googleLogin()).headers.get("location")).toBe(`${origin}/login?error=email`);
    expect(await (await me(first)).json()).toMatchObject({ email: "minsu@example.com" });
  });

  it("저장하다 실패하면 로그인 화면으로 보내고 값을 로그에 남기지 않는다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    identity = { ...identity, sub: "sub-in-log" };
    await pool.query("alter table sessions rename to sessions_off");
    try {
      expect((await googleLogin()).headers.get("location")).toBe(`${origin}/login?error=google`);
      expect(log.mock.calls).toEqual([["구글 로그인을 저장하지 못했습니다.", "DB 오류 42P01"]]);
    } finally {
      await pool.query("alter table sessions_off rename to sessions");
      log.mockRestore();
    }
  });

  it("운영에서는 두 쿠키 모두 __Host-로 보호하고 로그아웃하면 지운다", async () => {
    const production = { ...context, localLogin: false, secureCookies: true };
    const started = startGoogleLogin(production);
    const state = new URL(started.headers.get("location")!).searchParams.get("state");
    const done = await finishGoogleLogin(
      request(`/?state=${state}&code=c`, { cookie: cookieOf(started, "__Host-google_login") }),
      production,
    );
    expect(done.headers.get("location")).toBe(`${origin}/`);
    const out = await logOut(request("/", { body: {}, cookie: cookieOf(done, "__Host-session") }), production);
    for (const header of [started, done, out].flatMap((r) => r.headers.getSetCookie())) {
      expect(header).toMatch(/^__Host-/);
      expect(header).toMatch(/Path=\/;/);
      expect(header).toMatch(/Secure/);
      expect(header).not.toMatch(/Domain/i);
    }
    expect(await count("sessions")).toBe(0);
  });

  it("키가 없으면 404다", () => {
    expect(startGoogleLogin({ ...context, google: null }).status).toBe(404);
  });
});

it("DB를 직접 조회해도 이메일, 구글 계정 번호, 비밀번호, 세션 토큰이 보이지 않는다", async () => {
  const joined = await signUp(request("/", { body: { ...minsu, email: "other@example.com" } }), context);
  const started = startGoogleLogin(context);
  const state = new URL(started.headers.get("location")!).searchParams.get("state");
  await finishGoogleLogin(request(`/?state=${state}&code=c`, { cookie: cookieOf(started, "google_login") }), context);

  const dump = JSON.stringify([(await pool.query("select * from users")).rows, (await pool.query("select * from sessions")).rows]);
  expect([await count("users"), await count("sessions")]).toEqual([2, 2]);
  for (const secret of ["example.com", identity.sub, minsu.password, joined.cookies.get("session")!.value]) {
    expect(dump).not.toContain(secret);
  }
  await expect(pool.query("update users set email_enc = 'minsu@example.com'")).rejects.toThrow(/users_email_encrypted/);
  await expect(pool.query("update users set email_lookup = 'minsu@example.com'")).rejects.toThrow(/users_email_lookup_format/);
});

describe("로그아웃과 401", () => {
  it("로그인하지 않았거나 토큰이 틀리면 401이다", async () => {
    for (const cookie of [undefined, "session=", "session=wrong"]) {
      expect((await me(cookie)).status).toBe(401);
    }
  });

  it("로그아웃하면 복사해 둔 쿠키도 쓸 수 없다", async () => {
    const cookie = cookieOf(await signUp(request("/", { body: minsu }), context));
    expect((await me(cookie)).status).toBe(200);
    const response = await logOut(request("/", { body: {}, cookie }), context);
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toMatch(/session=;.*Max-Age=0/);
    expect((await me(cookie)).status).toBe(401);
  });

  it("다른 기기의 로그인은 유지한다", async () => {
    const first = cookieOf(await signUp(request("/", { body: minsu }), context));
    const second = cookieOf(await logIn(request("/", { body: minsu }), context));
    await logOut(request("/", { body: {}, cookie: first }), context);
    expect([(await me(first)).status, (await me(second)).status]).toEqual([401, 200]);
  });

  it("로그인했어도 다른 사이트가 보낸 변경 요청은 거부한다", async () => {
    const cookie = cookieOf(await signUp(request("/", { body: minsu }), context));
    const handle = vi.fn(() => new Response());
    const foreign = request("/", { body: {}, cookie, origin: "https://evil.example.com" });
    expect((await withUser(foreign, context, handle)).status).toBe(403);
    expect(handle).not.toHaveBeenCalled();
    expect((await withUser(request("/", { body: {}, cookie }), context, handle)).status).toBe(200);
  });

  it("만료된 세션은 401이다", async () => {
    const cookie = cookieOf(await signUp(request("/", { body: minsu }), context));
    await pool.query("update sessions set expires_at = now() - interval '1 second'");
    expect((await me(cookie)).status).toBe(401);
  });
});
