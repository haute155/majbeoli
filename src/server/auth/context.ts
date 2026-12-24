import { createFieldCipher, type FieldCipher } from "../crypto/field-cipher";
import { createLookupHash, type LookupHash } from "../crypto/lookup-hash";
import { createDatabase, type Database } from "../db/client";
import { createGoogleLogin, type GoogleLogin } from "./google";

export type AuthContext = {
  db: Database;
  cipher: FieldCipher;
  lookup: LookupHash;
  /** 브라우저가 접속하는 주소. 예: http://localhost:3100 */
  origin: string;
  /** 이메일과 비밀번호 로그인. 개발에서만 켠다. */
  localLogin: boolean;
  secureCookies: boolean;
  /** 구글 키가 없으면 null */
  google: GoogleLogin | null;
};

type Env = Record<string, string | undefined>;

/** 환경을 명시하지 않았거나 모르는 값이면 운영으로 보고 끈다. */
export function allowsLocalLogin(nodeEnv: string | undefined): boolean {
  return nodeEnv === "development";
}

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`${name}이(가) 없습니다. pnpm env:setup을 실행하세요.`);
  }
  return value;
}

export function readAuthConfig(env: Env): Omit<AuthContext, "db"> {
  const appUrl = required(env, "APP_URL");
  // "localhost:3100"처럼 http://를 빼도 주소로 해석되므로 앞부분까지 확인한다.
  if (!/^https?:\/\//.test(appUrl) || !URL.canParse(appUrl)) {
    throw new Error("APP_URL은 http:// 또는 https://로 시작해야 합니다.");
  }
  const { origin } = new URL(appUrl);
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  return {
    cipher: createFieldCipher(required(env, "DATA_ENCRYPTION_KEYS")),
    lookup: createLookupHash(required(env, "LOOKUP_HMAC_KEY")),
    origin,
    localLogin: allowsLocalLogin(env.NODE_ENV),
    secureCookies: env.NODE_ENV !== "development",
    google:
      clientId && clientSecret
        ? createGoogleLogin({
            clientId,
            clientSecret,
            redirectUri: `${origin}/api/auth/google/callback`,
          })
        : null,
  };
}

// 개발 서버가 코드를 다시 불러올 때마다 DB 연결이 늘지 않게 한다.
const store = globalThis as typeof globalThis & {
  majbeoliAuthContext?: AuthContext;
};

/** 환경 변수가 없어도 빌드할 수 있도록 첫 요청 때 만든다. */
export function getAuthContext(): AuthContext {
  store.majbeoliAuthContext ??= {
    ...readAuthConfig(process.env),
    db: createDatabase(required(process.env, "DATABASE_URL")).db,
  };
  return store.majbeoliAuthContext;
}
