import { randomBytes } from "node:crypto";
import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createFieldCipher } from "../crypto/field-cipher";
import { createLookupHash } from "../crypto/lookup-hash";
import { readAuthConfig } from "./context";
import { normalizeEmail } from "./email";
import { createGoogleLogin } from "./google";
import { hashPassword, verifyPassword } from "./password";
import { describeError } from "./errors";

const key = () => randomBytes(32).toString("base64");

describe("이메일 숨기기", () => {
  it("같은 이메일은 표기가 달라도 같은 찾기용 값이 된다", () => {
    const lookup = createLookupHash(key());
    const [a, b] = [" Minsu@Example.com ", "minsu@example.com"].map((e) => lookup("email", normalizeEmail(e)!));
    expect(a).toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("열쇠나 용도가 다르면 찾기용 값도 다르다", () => {
    const lookup = createLookupHash(key());
    expect(lookup("email", "1")).not.toBe(lookup("google_sub", "1"));
    expect(lookup("email", "1")).not.toBe(createLookupHash(key())("email", "1"));
  });

  it("잘못된 열쇠는 값을 드러내지 않고 거부한다", () => {
    expect(() => createLookupHash("secret")).toThrow(/^LOOKUP_HMAC_KEY 형식이 올바르지 않습니다\.$/);
  });

  it.each([null, 1, "", "minsu", "a@b", "a b@example.com", `${"a".repeat(250)}@example.com`])(
    "이메일이 아니면 거부한다: %s",
    (value) => expect(normalizeEmail(value)).toBeNull(),
  );

  it("사용자 이메일 암호문은 가계부 자리로 옮기면 읽을 수 없다", () => {
    const cipher = createFieldCipher(`k1:${key()}`);
    const id = "00000000-0000-4000-8000-000000000001";
    const at = { householdId: null, table: "users", rowId: id, column: "email_enc" };
    const stored = cipher.encryptText("minsu@example.com", at);
    expect(cipher.decryptText(stored, at)).toBe("minsu@example.com");
    expect(() => cipher.decryptText(stored, { ...at, householdId: id })).toThrow();
  });
});

describe("비밀번호", () => {
  it("맞는 비밀번호만 통과하고 저장값에 원문이 없다", async () => {
    const stored = await hashPassword("가상-비밀번호-1");
    expect(stored).not.toContain("가상");
    expect(await verifyPassword("가상-비밀번호-1", stored)).toBe(true);
    expect(await verifyPassword("가상-비밀번호-2", stored)).toBe(false);
    expect(await verifyPassword("가상-비밀번호-1", null)).toBe(false);
  });
});

describe("환경 설정", () => {
  const env = { APP_URL: "http://localhost:3100/", LOOKUP_HMAC_KEY: key(), DATA_ENCRYPTION_KEYS: `k1:${key()}` };

  it.each([
    ["development", "http://localhost:3100", true],
    ["development", "http://127.0.0.1:3100", true],
    ["development", "https://app.example.com", false],
    ["development", "https://localhost.example.com", false],
    ["development", "https://localhost@app.example.com", false],
    ["test", "http://localhost:3100", false],
    ["production", "http://localhost:3100", false],
    ["staging", "http://localhost:3100", false],
    ["", "http://localhost:3100", false],
    [undefined, "http://localhost:3100", false],
  ])("NODE_ENV가 %s이고 주소가 %s이면 이메일 로그인 허용은 %s다", (NODE_ENV, APP_URL, local) => {
    expect(readAuthConfig({ ...env, NODE_ENV, APP_URL })).toMatchObject({ localLogin: local, secureCookies: !local });
  });

  it.each(["localhost:3100", "ftp://localhost", "http://"])("주소가 아닌 APP_URL은 거부한다: %s", (APP_URL) => {
    expect(() => readAuthConfig({ ...env, APP_URL })).toThrow(/^APP_URL은/);
  });

  it("구글 키가 없거나 하나만 있으면 구글 로그인만 끈다", () => {
    expect(readAuthConfig(env)).toMatchObject({ google: null, origin: "http://localhost:3100", secureCookies: true });
    expect(readAuthConfig({ ...env, GOOGLE_CLIENT_ID: "id" }).google).toBeNull();
    expect(readAuthConfig({ ...env, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" }).google).not.toBeNull();
  });
});

describe("구글 신원 확인", () => {
  const valid = {
    iss: "https://accounts.google.com",
    aud: "client",
    exp: Math.floor(Date.now() / 1000) + 600,
    nonce: "nonce",
    sub: "1234567890",
    email: "Minsu@Example.com",
    email_verified: true,
  };
  const exchange = (claims: object, status = 200) => {
    const idToken = `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ id_token: idToken }, { status }));
    const google = createGoogleLogin(
      { clientId: "client", clientSecret: "secret", redirectUri: "http://localhost:3100/api/auth/google/callback" },
      fetcher,
    );
    return { google, fetcher, result: google.exchangeCode("code", "nonce") };
  };

  it("확인을 통과하면 계정 번호와 정리한 이메일을 돌려준다", async () => {
    const { result, fetcher } = exchange(valid);
    expect(await result).toEqual({ sub: "1234567890", email: "minsu@example.com" });
    expect(String(fetcher.mock.calls[0][1]?.body)).toContain("grant_type=authorization_code");
  });

  it.each([
    ["발급자", { iss: "https://evil.example.com" }],
    ["대상", { aud: "other" }],
    ["만료", { exp: 1 }],
    ["만료", { exp: undefined }],
    ["nonce", { nonce: "other" }],
    ["확인되지 않은 이메일", { email_verified: false }],
    ["계정 정보", { sub: "" }],
    ["계정 정보", { email: undefined }],
  ])("%s이(가) 맞지 않으면 거부하고 이메일을 드러내지 않는다", async (step, change) => {
    await expect(exchange({ ...valid, ...change }).result).rejects.toThrow(new Error(`구글 로그인 실패: ${step}`));
  });

  it("구글이 오류로 답하면 거부한다", async () => {
    await expect(exchange(valid, 400).result).rejects.toThrow("구글 로그인 실패: 응답 상태 400");
  });

  it("구글로 보낼 때 state와 nonce를 넣고 비밀값은 넣지 않는다", () => {
    const { google } = exchange(valid);
    const url = new URL(google.authorizationUrl({ state: "s", nonce: "n" }));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      state: "s", nonce: "n", client_id: "client", response_type: "code", scope: "openid email",
      redirect_uri: "http://localhost:3100/api/auth/google/callback",
    });
    expect(url.href).not.toContain("secret");
  });
});

it("DB 오류를 기록할 때 쿼리에 넣은 값을 남기지 않는다", () => {
  const cause = Object.assign(new Error("detail minsu@example.com"), { code: "23505" });
  const error = new DrizzleQueryError("insert", ["minsu@example.com"], cause);
  expect(describeError(error)).toBe("DB 오류 23505");
});
