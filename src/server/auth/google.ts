import { normalizeEmail } from "./email";

const AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS: unknown[] = [
  "https://accounts.google.com",
  "accounts.google.com",
];

export type GoogleIdentity = { sub: string; email: string };

export type GoogleLogin = {
  authorizationUrl(input: { state: string; nonce: string }): string;
  /** 구글이 준 일회용 코드를 신원으로 바꾼다. 확인하지 못하면 오류를 낸다. */
  exchangeCode(code: string, nonce: string): Promise<GoogleIdentity>;
};

// 코드, 토큰, 이메일이 로그에 남지 않도록 오류에는 실패한 단계만 적는다.
const fail = (step: string) => new Error(`구글 로그인 실패: ${step}`);

function parseClaims(idToken: unknown): Record<string, unknown> {
  try {
    const payload = String(idToken).split(".")[1];
    const claims: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (claims && typeof claims === "object") {
      return claims as Record<string, unknown>;
    }
  } catch {
    // 아래에서 같은 오류로 처리한다.
  }
  throw fail("ID 토큰 형식");
}

export function createGoogleLogin(
  config: { clientId: string; clientSecret: string; redirectUri: string },
  fetcher: typeof fetch = fetch,
): GoogleLogin {
  const { clientId, clientSecret, redirectUri } = config;
  return {
    authorizationUrl({ state, nonce }) {
      const url = new URL(AUTHORIZATION_URL);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email",
        state,
        nonce,
        // 함께 쓰는 컴퓨터에서 다른 사람의 계정으로 바로 로그인되지 않게 한다.
        prompt: "select_account",
      }).toString();
      return url.toString();
    },

    async exchangeCode(code, nonce) {
      let response: Response;
      try {
        response = await fetcher(TOKEN_URL, {
          method: "POST",
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw fail("연결");
      }
      if (!response.ok) throw fail(`응답 상태 ${response.status}`);
      const body = (await response.json().catch(() => null)) as {
        id_token?: unknown;
      } | null;

      // 토큰을 브라우저가 아니라 구글에서 HTTPS로 직접 받으므로 서명은 확인하지 않는다.
      // https://developers.google.com/identity/openid-connect/openid-connect
      const claims = parseClaims(body?.id_token);
      if (!ISSUERS.includes(claims.iss)) throw fail("발급자");
      if (claims.aud !== clientId) throw fail("대상");
      if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now()) {
        throw fail("만료");
      }
      if (claims.nonce !== nonce) throw fail("nonce");
      if (claims.email_verified !== true && claims.email_verified !== "true") {
        throw fail("확인되지 않은 이메일");
      }
      const email = normalizeEmail(claims.email);
      if (typeof claims.sub !== "string" || !claims.sub || !email) {
        throw fail("계정 정보");
      }
      return { sub: claims.sub, email };
    },
  };
}
